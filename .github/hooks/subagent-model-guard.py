#!/usr/bin/env python3
"""Keep subagent launches on the models provided by Vizards.deepseek-v4-for-copilot.

Registered by .github/hooks/subagent-model-guard.json on four events:

  context  sessionStart / subagentStart / userPromptSubmitted
           Emits the subagent model policy as additionalContext.
  pretool  preToolUse on the subagent tool
           Denies a launch whose `model` is not one of the models the extension
           contributes. A missing model is denied too, because the runtime would
           fall back to a model from another provider.

The allowed models are read from the installed extension's package.json
(contributes.configuration.properties."deepseek-copilot.modelIdOverrides".default)
so a new extension version that adds a model stays allowed without editing this
file. When the extension cannot be found the built-in list is used.

Every code path is fail-open: only a confirmed policy violation produces a deny.
"""

import json
import os
import sys
from pathlib import Path

EXTENSION_ID = "vizards.deepseek-v4-for-copilot"
VENDOR = "deepseek"
PREFERRED = f"{VENDOR}/deepseek-flash"  # DeepSeek V4.1 Flash - the repo default
FALLBACK_MODELS = (
    "deepseek-flash",
    "deepseek-v4-flash",
    "deepseek-v4-pro",
    "deepseek-v4-flash-vision-exp",
)
SUBAGENT_TOOLS = {"task", "agent", "runsubagent", "run_subagent", "subagent", "spawn_agent"}
MAX_STDIN_BYTES = 1 * 1024 * 1024


def _extension_roots():
    home = Path.home()
    roots = [
        home / ".vscode" / "extensions",
        home / ".vscode-insiders" / "extensions",
        home / ".vscode-server" / "extensions",
    ]
    env = os.environ.get("VSCODE_EXTENSIONS")
    if env:
        roots.insert(0, Path(env))
    return roots


def _version_key(folder_name):
    tail = folder_name[len(EXTENSION_ID) + 1:]
    key = []
    for part in tail.split("."):
        digits = "".join(ch for ch in part if ch.isdigit())
        key.append(int(digits) if digits else 0)
    return key


def _installed_manifest():
    best = None
    best_key = (-1,)
    for root in _extension_roots():
        try:
            candidates = list(root.glob(EXTENSION_ID + "-*/package.json"))
        except OSError:
            continue
        for pkg in candidates:
            key = _version_key(pkg.parent.name)
            if best is None or key >= best_key:
                best, best_key = pkg, key
    return best


def extension_models():
    """Model ids the extension contributes, newest installed version first."""
    manifest = _installed_manifest()
    if manifest is not None:
        try:
            data = json.loads(manifest.read_text(encoding="utf-8"))
            overrides = (
                data.get("contributes", {})
                .get("configuration", {})
                .get("properties", {})
                .get("deepseek-copilot.modelIdOverrides", {})
                .get("default")
            )
            if isinstance(overrides, dict) and overrides:
                return tuple(overrides.keys())
        except (OSError, ValueError):
            pass
    return FALLBACK_MODELS


def normalize(model):
    """'deepseek/deepseek-flash' and 'deepseek-flash' compare equal."""
    value = (model or "").strip().lower()
    prefix = VENDOR + "/"
    if value.startswith(prefix):
        value = value[len(prefix):]
    return value


def permitted_text(models, skip_preferred=False):
    ordered = [m for m in models if m != "deepseek-flash"]
    if not skip_preferred and any(m == "deepseek-flash" for m in models):
        ordered.insert(0, "deepseek-flash")
    return ", ".join(f"`{VENDOR}/{m}`" for m in ordered)


def policy_text(models):
    permitted = permitted_text(models, skip_preferred=True)
    return (
        "## Subagent model policy (enforced by a repository hook)\n"
        "Every subagent launched with the task tool must run on a model contributed by the "
        "Vizards.deepseek-v4-for-copilot extension, and `model` must be passed explicitly on the call. "
        f"Use `{PREFERRED}` (DeepSeek V4.1 Flash). Also permitted: {permitted}. "
        "Never pass a GitHub-hosted model (Claude, GPT, Gemini, Grok and similar), and never substitute one "
        "when DeepSeek is unavailable - report the problem and stop. Leave reasoning_effort and context_tier "
        "unset unless the user asks for them. A preToolUse hook denies a task call that breaks this rule."
    )


def pretool_decision(payload, allowed, models):
    tool = str(payload.get("toolName") or payload.get("tool_name") or "").strip().lower()
    if tool not in SUBAGENT_TOOLS:
        return {}

    args = payload.get("toolArgs", payload.get("tool_input"))
    if isinstance(args, str):
        try:
            args = json.loads(args)
        except ValueError:
            args = {}
    if not isinstance(args, dict):
        args = {}

    model = args.get("model") or args.get("modelId") or args.get("model_id")
    if isinstance(model, str) and normalize(model) in allowed:
        return {}

    permitted = permitted_text(models)
    if isinstance(model, str) and model.strip():
        reason = (
            f"Subagent launch blocked by the repository hook: model '{model}' is not provided by the "
            f"Vizards.deepseek-v4-for-copilot extension. Retry with model: \"{PREFERRED}\" "
            f"(permitted: {permitted})."
        )
    else:
        reason = (
            "Subagent launch blocked by the repository hook: no model was passed, so the runtime would pick "
            "a model outside the Vizards.deepseek-v4-for-copilot extension. Retry with "
            f"model: \"{PREFERRED}\" (permitted: {permitted})."
        )
    return {"permissionDecision": "deny", "permissionDecisionReason": reason}


def read_payload():
    try:
        if sys.stdin.isatty():
            return {}
        raw = sys.stdin.buffer.read(MAX_STDIN_BYTES)
    except (OSError, ValueError):
        return {}
    if not raw.strip():
        return {}
    try:
        payload = json.loads(raw.decode("utf-8", "replace"))
    except ValueError:
        return {}
    return payload if isinstance(payload, dict) else {}


def main():
    mode = (sys.argv[1] if len(sys.argv) > 1 else "context").strip().lower()
    payload = read_payload()
    try:
        models = extension_models()
        allowed = {normalize(m) for m in models}
        if mode == "pretool":
            output = pretool_decision(payload, allowed, models)
        else:
            output = {"additionalContext": policy_text(models)}
    except Exception as exc:  # fail open: a hook fault must never block a call
        sys.stderr.write(f"subagent-model-guard: {exc}\n")
        output = {}
    sys.stdout.write(json.dumps(output))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # pragma: no cover - defensive, keeps the hook fail-open
        sys.stderr.write(f"subagent-model-guard: {exc}\n")
        sys.stdout.write("{}")
        sys.exit(0)
