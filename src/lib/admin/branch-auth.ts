/**
 * Branch-level authorization for admin write/read routes (Şube Stokları,
 * Teslimat Slotları). Scope comes from the signed session cookie on every
 * request — never from a client field: Merkez Yönetim may act on any real
 * branch, a branch manager only on their own. Every id must be a real branch
 * ("", "all", "Tümü" are refused); every branch in a request is checked, the
 * first refusal answers.
 */
import { getBranch } from "../branch";
import { resolveAdminScope, type AdminScope } from "./access";

export type BranchAuth = { ok: true; scope: AdminScope } | { ok: false; status: number; error: string };

export async function authorizeBranches(branchIds: string[]): Promise<BranchAuth> {
  const scope = await resolveAdminScope();
  if (!scope) return { ok: false, status: 401, error: "Oturum açmanız gerekiyor." };
  if (branchIds.length === 0) return { ok: false, status: 400, error: "Geçerli bir şube seçin." };
  for (const id of branchIds) {
    if (!getBranch(id)) return { ok: false, status: 400, error: "Geçerli bir şube seçin." };
    if (scope.authorizedBranchIds && !scope.authorizedBranchIds.includes(id)) {
      return { ok: false, status: 403, error: "Bu şube için yetkiniz yok." };
    }
  }
  return { ok: true, scope };
}
