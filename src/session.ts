import { existsSync, renameSync, rmSync } from 'node:fs';

/** Uma sessão encerrada não volta. Tirando ela do caminho, o próximo início já pede para parear. */
export function setAsideSession(authPath: string): void {
  if (!existsSync(authPath)) return;
  const old = `${authPath}-encerrada`;
  rmSync(old, { recursive: true, force: true });
  renameSync(authPath, old);
}
