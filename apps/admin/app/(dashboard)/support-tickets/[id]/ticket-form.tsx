"use client";

import { TicketStatus } from "../ticket-status";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check, ChevronRight, LockKeyhole, MessageSquare, Send, UserRound } from "lucide-react";
import { Dialog, DialogContent } from "@welpco/ui";
import { AdminDateTime } from "@/components/admin-date-time";
import { QueueBackLink, QueueNextLink, RelatedLink } from "@/components/queue-navigation";
import { SignInAgain } from "@/components/sign-in-again";
import { useTicketDrafts, type TicketDraft } from "@/components/ticket-drafts";
import { ApiClientError } from "@/lib/api/client";
import {
  categories, getAdminSupportTicket, patchAdminSupportTicket, priorities, sendTicketReply, statuses,
  type SupportTicketDetail, type TicketFields,
} from "@/lib/services/admin-support-tickets-service";
import ui from "@/components/collection.module.css";
import s from "../support.module.css";

function ownerName(ticket: SupportTicketDetail, id: string | null) {
  if (!id) return "Unassigned";
  return ticket.agents.find(a => a.id === id)?.email ?? (ticket.assignedToUserId === id ? ticket.assigneeEmail : undefined) ?? "#" + id.slice(0, 8);
}

export function SupportTicketForm({ initial, viewer }: { initial: SupportTicketDetail; viewer?: string }) {
  const drafts = useTicketDrafts();
  const [saved, setSaved] = useState(initial);
  const ticket = initial.revision > saved.revision ? initial : saved;
  const { id } = ticket;
  const [draft, setDraft] = useState<TicketDraft>(() => drafts.get(id) ?? { revision: initial.revision, changes: {}, reply: "" });
  const { changes, reply } = draft;
  const edited = Object.keys(changes).length > 0;
  const dirty = edited || !!reply;
  const conflict = dirty && draft.revision !== ticket.revision;
  const values = { ...ticket, ...changes };
  const [confirm, setConfirm] = useState<"reply" | "save" | null>(null);
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const blocked = busy || check || expired || conflict;
  const lock = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const cache = useQueryClient();
  const requester = ticket.requesterEmail ?? "Account #" + ticket.userId.slice(0, 8);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function remember(next: TicketDraft) {
    if (next.reply || Object.keys(next.changes).length) drafts.set(id, next);
    else drafts.delete(id);
    setDraft(next);
    setNotice("");
    setError("");
  }

  function edit<K extends keyof TicketFields>(key: K, value: TicketFields[K]) {
    const next = { ...changes, [key]: value };
    if (value === ticket[key]) delete next[key];
    remember({ changes: next, reply, revision: ticket.revision });
  }

  async function submit(action: "save" | "reply" | "reload") {
    if (lock.current || (blocked && action !== "reload")) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const latest = action === "reply" ? await sendTicketReply(id, draft.revision, reply.trim())
        : action === "save" ? await patchAdminSupportTicket(id, draft.revision, changes)
        : await getAdminSupportTicket(id);
      setSaved(latest);
      setCheck(false);
      if (action === "reload") {
        const sent = latest.replies.some(r => r.authorUserId === viewer && r.body === reply.trim()
          && !ticket.replies.some(prev => prev.id === r.id));
        const pending = Object.fromEntries(Object.entries(changes).filter(([key, value]) => latest[key as keyof TicketFields] !== value));
        remember({ changes: pending, reply: sent ? "" : reply, revision: draft.revision });
        setNotice(sent ? "Your reply is already in the conversation." : "Latest ticket loaded.");
      } else {
        remember({ changes: action === "save" ? {} : changes, reply: action === "reply" ? "" : reply, revision: latest.revision });
        setNotice(action === "reply" ? "Reply sent in-app to " + requester + "." : "Ticket saved. No message was sent.");
      }
      void cache.invalidateQueries({ queryKey: ["adminDashboard"] });
      router.refresh();
    } catch (e) {
      const code = e instanceof ApiClientError ? e.statusCode : undefined;
      if (code === 401) setExpired(true);
      if (action === "reload" || !code || code >= 500 || code === 409) {
        setCheck(true);
        setError(action === "reload" ? "Could not load the latest version. Your draft is still here."
          : code === 409 ? "Someone updated this ticket. Check the latest version before continuing."
          : "Could not confirm the result. Check the latest version before trying again.");
      } else setError(e instanceof Error ? e.message : "Could not save the ticket.");
    } finally {
      setConfirm(null);
      setBusy(false);
      lock.current = false;
      requestAnimationFrame(() => feedback.current?.focus());
    }
  }

  return <div className={ui.page}>
    <nav className={s.nav} aria-label="Ticket navigation">
      <QueueBackLink href="/support-tickets">← Support tickets</QueueBackLink>
      <Link href={`/audit-logs?ticketId=${id}`} prefetch={false}>Activity log</Link>
      <QueueNextLink list="/support-tickets">Next ticket <ChevronRight size={16} /></QueueNextLink>
    </nav>
    <header className={s.title}>
      <div className={s.tags}><TicketStatus status={ticket.status} />
        <span data-priority={ticket.priority}>{priorities[ticket.priority]} priority</span>
        <small>{categories[ticket.category] ?? ticket.category} · #{id.slice(0, 8)}</small></div>
      <h1>{ticket.subject}</h1>
      <div className={s.links}>
        <RelatedLink href={"/users/" + ticket.userId}>Requester · {requester} <ArrowUpRight size={15} /></RelatedLink>
        {ticket.reportedUserId && <RelatedLink href={"/users/" + ticket.reportedUserId}>Reported account · {ticket.reportedEmail ?? ticket.reportedUserId.slice(0, 8)} <ArrowUpRight size={15} /></RelatedLink>}
        {ticket.bookingId && <RelatedLink href={"/bookings/" + ticket.bookingId}>Booking #{ticket.bookingId.slice(0, 8)} <ArrowUpRight size={15} /></RelatedLink>}
      </div>
    </header>
    <div ref={feedback} tabIndex={-1} className={s.feedback}>
      {expired ? <div className={ui.notice} role="alert">Session expired. <SignInAgain /></div> :
        error ? <div className={ui.notice} role="alert">{error} {check &&
          <button className={ui.soft} disabled={busy} onClick={() => submit("reload")}>Check latest version</button>}</div> :
        conflict ? <div className={ui.notice} data-tone="warn" role="alert">
          <strong>The saved ticket changed. Your edits are still below.</strong>
          <p>Saved · {statuses[ticket.status]} · {priorities[ticket.priority]} · {ownerName(ticket, ticket.assignedToUserId)}</p>
          {"internalNote" in changes && <p className={s.body}>Saved private note · {ticket.internalNote || "None"}</p>}
          <div className={ui.actions}>
            <button className={ui.soft} onClick={() => remember({ ...draft, revision: ticket.revision })}>Keep my edits for review</button>
            <button className={ui.quiet} onClick={() => remember({ changes: {}, revision: ticket.revision, reply: "" })}>Discard my draft</button>
          </div>
        </div> : notice && <div className={ui.notice} role="status">{notice}</div>}
    </div>
    <nav className={s.jump} aria-label="Ticket sections">
      <a href="#reply">Reply</a><a href="#triage">Manage ticket</a><a href="#note">Private note</a>
    </nav>
    <div className={s.layout}>
      <section className={s.panel} aria-label="Conversation">
        <h2><MessageSquare size={18} />Conversation</h2>
        <div className={s.thread}>
          <article>
            <div><strong>Requester</strong><small><AdminDateTime value={ticket.createdAt} /></small></div>
            <p className={s.body}>{ticket.description || "No further details provided."}</p>
          </article>
          {ticket.replies.map(r => <article key={r.id} className={s.sent}>
            <div><strong>{r.authorUserId === viewer ? "You" : ownerName(ticket, r.authorUserId)} · Support</strong>
              <small><AdminDateTime value={r.createdAt} /></small></div>
            <p className={s.body}>{r.body}</p>
          </article>)}
        </div>
        <div className={s.compose} id="reply">
          {ticket.status === "closed" && <p>Reopen this ticket to send another reply.</p>}
          {(ticket.status !== "closed" || reply) && <>
            <label>Reply to requester
              <textarea className="admin-input" rows={5} value={reply} maxLength={2000} disabled={blocked}
                placeholder="Write an update or explain the next step…"
                onChange={e => remember({ changes, reply: e.target.value, revision: ticket.revision })} />
            </label>
            <small>In-app notification to {requester} only. {ticket.reportedUserId && "The reported account won’t receive this."}</small>
            <div className={ui.spread}><small>{reply.length} / 2,000</small>
              <button className={ui.primary} disabled={blocked || !reply.trim() || ticket.status === "closed"} onClick={() => setConfirm("reply")}>
                Preview reply <ChevronRight size={16} /></button>
            </div>
          </>}
        </div>
      </section>
      <section id="triage" className={s.panel} aria-label="Manage ticket">
        <h2><UserRound size={18} />Manage ticket</h2>
        <div className={s.fields}>
          <label>Assigned to
            <select className="admin-input" value={values.assignedToUserId ?? ""} disabled={blocked}
              onChange={e => edit("assignedToUserId", e.target.value || null)}>
              <option value="">Unassigned</option>
              {ticket.assignedToUserId && !ticket.agents.some(a => a.id === ticket.assignedToUserId) &&
                <option disabled value={ticket.assignedToUserId}>{ticket.assigneeEmail || "Inactive administrator"}</option>}
              {ticket.agents.map(a => <option key={a.id} value={a.id}>{a.email}{a.id === viewer && " (you)"}</option>)}
            </select>
          </label>
          {viewer && viewer !== values.assignedToUserId && ticket.agents.some(a => a.id === viewer) &&
            <button className={s.assign} disabled={blocked} onClick={() => edit("assignedToUserId", viewer)}>Assign to me</button>}
          <div className={s.pair}>
            <label>Status<select className="admin-input" disabled={blocked} value={values.status}
              onChange={e => edit("status", e.target.value as TicketFields["status"])}>
              {Object.entries(statuses).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select></label>
            <label>Priority<select className="admin-input" disabled={blocked} value={values.priority}
              onChange={e => edit("priority", e.target.value as TicketFields["priority"])}>
              {Object.entries(priorities).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select></label>
          </div>
          <div className={s.note} id="note">
            <label><span><LockKeyhole size={15} />Private note</span>
              <textarea className="admin-input" rows={4} maxLength={4000} disabled={blocked}
                placeholder="Leave context for the next teammate…" value={values.internalNote ?? ""}
                onChange={e => edit("internalNote", e.target.value || null)} />
            </label>
            <small>Staff only · Never included in a reply</small>
          </div>
          <div className={ui.spread}>
            {edited ? <button disabled={blocked} className={ui.quiet} onClick={() => remember({ ...draft, changes: {} })}>Reset edits</button>
              : <small>Updated <AdminDateTime value={ticket.updatedAt} /></small>}
            <button disabled={blocked || !edited} className={ui.primary} onClick={() => {
              if (changes.status === "closed" || changes.status === "resolved") setConfirm("save");
              else void submit("save");
            }}><Check size={16} />Save changes</button>
          </div>
        </div>
      </section>
    </div>
    {dirty && <small>Unsaved drafts stay in this tab while you browse. Refreshing or signing out clears them.</small>}
    {confirm && <Dialog open onOpenChange={v => { if (!v && !busy) setConfirm(null); }}>
      <DialogContent maxWidth="510px" title={confirm === "reply" ? "Send this reply?" : "Mark ticket " + statuses[values.status].toLowerCase() + "?"}
        description={confirm === "reply" ? "Only the original requester receives this in-app notification." : "This changes the ticket status. No message will be sent."}>
        <div className={ui.sheet}>
          {confirm === "reply" ? <>
            <strong>To · {requester}</strong>
            <p className={s.body}>{reply.trim()}</p>
            <small>Private notes and ticket changes stay separate.</small>
          </> : <>
            <strong>{ticket.subject}</strong>
            <p>{statuses[ticket.status]} → {statuses[values.status]} · {priorities[values.priority]} priority</p>
            {reply && <p className={ui.notice} data-tone="warn">Your reply is still a draft. Go back to send it first.</p>}
          </>}
          <div className={ui.actions}>
            <button className={ui.soft} disabled={busy} onClick={() => setConfirm(null)}>Go back</button>
            <button className={ui.primary} disabled={busy || blocked} onClick={() => submit(confirm)}>
              {confirm === "reply" && <Send size={16} />}{busy ? "Saving…" : confirm === "reply" ? "Send reply" : "Confirm changes"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>}
  </div>;
}
