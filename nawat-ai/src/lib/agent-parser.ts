export interface AgentFileAction {
  path: string;
  action: "write" | "patch" | "delete";
  content: string;
  search?: string;
  replace?: string;
}

export interface AgentCodeRun {
  lang: "python" | "javascript";
  code: string;
}

export interface ParsedAgentResponse {
  cleanExplanation: string;
  fileActions: AgentFileAction[];
  codeRuns: AgentCodeRun[];
}

/**
 * Parses structured XML actions emitted by the Claude Code / Codex agent:
 * <file_action path="index.html" action="write">...content...</file_action>
 * <file_action path="app.js" action="patch"><search>old</search><replace>new</replace></file_action>
 * <file_action path="old.js" action="delete"></file_action>
 * <run_code lang="python">print("hello")</run_code>
 */
export function parseAgentResponse(rawText: string): ParsedAgentResponse {
  const fileActions: AgentFileAction[] = [];
  const codeRuns: AgentCodeRun[] = [];

  const fileRegex =
    /<file_action\s+path="([^"]+)"(?:\s+action="(write|patch|delete)")?\s*>([\s\S]*?)<\/file_action>/g;

  let match: RegExpExecArray | null;
  while ((match = fileRegex.exec(rawText)) !== null) {
    const rawPath = match[1].trim().replace(/^\/+/, "");
    const action = (match[2] as "write" | "patch" | "delete") || "write";
    const body = match[3];

    if (action === "patch") {
      const searchMatch = body.match(/<search>([\s\S]*?)<\/search>/);
      const replaceMatch = body.match(/<replace>([\s\S]*?)<\/replace>/);
      fileActions.push({
        path: rawPath,
        action: "patch",
        content: body,
        search: searchMatch ? searchMatch[1].replace(/^\n|\n$/g, "") : undefined,
        replace: replaceMatch ? replaceMatch[1].replace(/^\n|\n$/g, "") : "",
      });
    } else {
      fileActions.push({
        path: rawPath,
        action,
        content: body.replace(/^\n|\n$/g, ""),
      });
    }
  }

  const runRegex = /<run_code\s+lang="(python|javascript)"\s*>([\s\S]*?)<\/run_code>/g;
  while ((match = runRegex.exec(rawText)) !== null) {
    codeRuns.push({
      lang: match[1] as "python" | "javascript",
      code: match[2].replace(/^\n|\n$/g, ""),
    });
  }

  const cleanExplanation = rawText
    .replace(fileRegex, "")
    .replace(runRegex, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    cleanExplanation,
    fileActions,
    codeRuns,
  };
}

export function applyFileActionsToWorkspace(
  currentFiles: Record<string, string>,
  actions: AgentFileAction[]
): Record<string, string> {
  const updated = { ...currentFiles };

  for (const act of actions) {
    if (!act.path) continue;
    if (act.action === "delete") {
      delete updated[act.path];
    } else if (act.action === "patch" && act.search && updated[act.path]) {
      if (updated[act.path].includes(act.search)) {
        updated[act.path] = updated[act.path].replace(act.search, act.replace ?? "");
      } else {
        // Fallback if exact match slightly shifted
        updated[act.path] = act.replace || updated[act.path];
      }
    } else {
      updated[act.path] = act.content;
    }
  }

  return updated;
}
