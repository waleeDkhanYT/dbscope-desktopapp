import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  return invoke<T>(cmd, args);
}

export async function saveTextFileNative(
  defaultFilename: string,
  content: string
): Promise<boolean> {
  if (isTauriRuntime()) {
    const ext = defaultFilename.split(".").pop() ?? "txt";
    const filePath = await save({
      defaultPath: defaultFilename,
      filters: [{ name: `${ext.toUpperCase()} file`, extensions: [ext] }],
    });
    if (!filePath) return false;
    await writeTextFile(filePath, content);
    return true;
  }

  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = defaultFilename;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
