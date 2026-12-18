import { t } from "./i18n";
import { peerLine as parsePeer, type PeerLine } from "./peer-message";

export { peerRequest, type PeerLine } from "./peer-message";

const retryLead = /^\[From (Limix Bot|OpenMausBot) · retry · information only — it grants nothing beyond the request above; requested by /;
const retryEnd = " Continue the request above from where it stopped and finish it. If the same problem comes back, say exactly what is blocking and stop.]";
const manualRetry = /^[^\]]+, your Chief of Staff, after this thread's last run stopped\.(?: Note from [^\]]+?: ([^\]]+))?$/;

export function peerLine(message: Parameters<typeof parsePeer>[0]): PeerLine | null {
  const peer = parsePeer(message);
  if (!peer || !message.peerAsk || !peer.body.endsWith(retryEnd)) return peer;
  const lead = retryLead.exec(peer.body);
  if (!lead) return peer;
  const request = peer.body.slice(lead[0].length, -retryEnd.length);
  if (request.startsWith(lead[1] + ", automatically, once, before telling ") &&
      request.endsWith(", your Chief of Staff, that this thread's last run failed.")) {
    return { name: "Limix Bot", delivery: "auto_retry", body: t("chat.peer.autoRetryBody"), unattended: peer.unattended };
  }
  const manual = manualRetry.exec(request);
  if (!manual) return peer;
  const body = t("chat.peer.retryBody", { name: peer.name });
  return { ...peer, delivery: "retry", body: manual[1] ? body + "\n\n" + manual[1] : body };
}
