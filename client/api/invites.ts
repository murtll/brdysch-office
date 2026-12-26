import type { InvitePreview, ReferralInvite } from "@shared/types";
import { api } from "./client";

export async function getReferralInvite(): Promise<ReferralInvite> {
  const res = await api.get<{ invite: ReferralInvite }>("/invites/referral");
  return res.invite;
}

export async function rotateReferralInvite(): Promise<ReferralInvite> {
  const res = await api.post<{ invite: ReferralInvite }>("/invites/referral/rotate");
  return res.invite;
}

export async function previewInvite(token: string): Promise<InvitePreview> {
  const res = await api.get<{ preview: InvitePreview }>(`/invites/${encodeURIComponent(token)}`);
  return res.preview;
}

export async function acceptInvite(
  token: string,
): Promise<{ studentRecordId: string; teacherId: string; alreadyLinked: boolean }> {
  return api.post<{ studentRecordId: string; teacherId: string; alreadyLinked: boolean }>(
    `/invites/${encodeURIComponent(token)}/accept`,
  );
}
