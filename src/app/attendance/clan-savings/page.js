"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/attendanceApi";
import { formatDiamonds } from "@/lib/money";
import { formatShortDate } from "@/lib/weeks";
import { useAdminProfile } from "@/lib/adminProfile";
import { ConfirmModal } from "../components/Modal";
import ui from "../components/attendance-ui.module.css";
import styles from "./clan-savings.module.css";
import { AssignModal, HistoryModal, ItemActionModal, ItemFormModal, SavingFormModal, WithdrawalFormModal } from "./ClanSavingsModals";

const CLAN_KEY = "clan_savings_clan";
const ITEM_FILTERS = [
  { value: "", label: "All items" },
  { value: "free", label: "Free" },
  { value: "assigned", label: "Assigned" },
  { value: "sold", label: "Sold" },
];
const MOVEMENT_FILTERS = [
  { value: "", label: "All movements" },
  { value: "credit", label: "Credit (deposits)" },
  { value: "debit", label: "Debit (withdrawals)" },
];

// Statement of deposits (credit, after tax) and diamond withdrawals (debit) with a running balance,
// oldest first for the running balance and returned newest first. Item purchases are not part of it.
function buildStatement(savings, withdrawals) {
  const rows = [
    ...savings.map((s) => ({ key: `s${s.id}`, kind: "credit", date: s.saving_date, at: s.created_at ?? "", id: s.id, record: s, credit: s.after_tax, debit: 0 })),
    ...withdrawals.map((w) => ({ key: `w${w.id}`, kind: "debit", date: w.withdrawal_date, at: w.created_at ?? "", id: w.id, record: w, credit: 0, debit: w.amount })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at) || a.key.localeCompare(b.key));
  let balance = 0;
  rows.forEach((row) => {
    balance += row.credit - row.debit;
    row.balance = balance;
  });
  return rows.reverse();
}

export default function ClanSavingsPage() {
  const [clans, setClans] = useState([]);
  const [members, setMembers] = useState([]);
  const [taxes, setTaxes] = useState([]);
  const [clanId, setClanId] = useState("");
  const [tab, setTab] = useState("savings");
  const [savings, setSavings] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [movement, setMovement] = useState("");
  const [summary, setSummary] = useState({ balance: 0, total_deposited: 0, total_spent: 0 });
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [itemStatus, setItemStatus] = useState("");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const profile = useAdminProfile();
  const isSuperAdmin = profile?.role === "superadmin";

  useEffect(() => {
    Promise.all([apiFetch("/api/clans"), apiFetch("/api/members"), apiFetch("/api/loan-taxes")])
      .then(([c, m, t]) => {
        setClans(c);
        setMembers(m);
        setTaxes([...t].sort((a, b) => a.id - b.id));
        const saved = localStorage.getItem(CLAN_KEY);
        setClanId(String((c.find((x) => String(x.id) === saved) ?? c[0])?.id ?? ""));
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  const clan = clans.find((c) => String(c.id) === clanId) ?? null;
  const clanMembers = useMemo(
    () => members.filter((m) => m.clan_id === clan?.id).sort((a, b) => a.ign.localeCompare(b.ign)),
    [members, clan]
  );

  const load = useCallback(async () => {
    if (!clanId) return;
    setLoading(true);
    setError("");
    try {
      const [savingData, itemData] = await Promise.all([
        apiFetch(`/api/clan-savings?clan_id=${clanId}`),
        apiFetch(`/api/clan-savings/items?clan_id=${clanId}`),
      ]);
      setSavings(savingData.savings);
      setWithdrawals(savingData.withdrawals ?? []);
      setSummary(savingData.summary);
      setItems(itemData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [clanId]);

  useEffect(() => {
    load();
  }, [load]);

  function pickClan(value) {
    setClanId(value);
    localStorage.setItem(CLAN_KEY, value);
  }

  const saved = () => {
    setModal(null);
    load();
  };

  async function runDelete() {
    setBusy(true);
    try {
      const path =
        modal.type === "deleteSaving"
          ? `/api/clan-savings/${modal.saving.id}`
          : modal.type === "deleteWithdrawal"
            ? `/api/clan-savings/withdrawals/${modal.withdrawal.id}`
            : `/api/clan-savings/items/${modal.item.id}`;
      await apiFetch(path, { method: "DELETE" });
      setModal(null);
      await load();
    } catch (err) {
      setModal(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const q = search.trim().toLowerCase();
  const statement = useMemo(() => buildStatement(savings, withdrawals), [savings, withdrawals]);
  const visibleStatement = statement.filter(
    (row) =>
      (!movement || row.kind === movement) &&
      (!q || (row.record.member?.ign ?? "").toLowerCase().includes(q) || (row.record.note ?? "").toLowerCase().includes(q))
  );
  const visibleItems = items.filter(
    (i) =>
      (!itemStatus || i.status === itemStatus) &&
      (!q || i.name.toLowerCase().includes(q) || (i.assigned_member?.ign ?? "").toLowerCase().includes(q))
  );
  const count = (status) => items.filter((i) => i.status === status).length;

  return (
    <div className={ui.page}>
      <div className={ui.header}>
        <div>
          <h1 className={ui.title}>Clan Savings</h1>
          <p className={ui.subtitle}>Diamonds saved for the clan, and the items bought with them</p>
        </div>
        <div className={styles.filters}>
          <select className={ui.select} style={{ width: "auto" }} value={clanId} onChange={(e) => pickClan(e.target.value)} aria-label="Clan">
            {clans.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {clan && tab === "savings" && (
            <button className={ui.btnPrimary} onClick={() => setModal({ type: "saving", saving: null })}>+ New saving</button>
          )}
          {clan && tab === "savings" && isSuperAdmin && (
            <button className={ui.btnGhost} onClick={() => setModal({ type: "withdrawal", withdrawal: null })} disabled={summary.balance <= 0} title={summary.balance <= 0 ? "No savings to withdraw" : undefined}>
              − Withdraw diamonds
            </button>
          )}
          {clan && tab === "items" && (
            <button className={ui.btnPrimary} onClick={() => setModal({ type: "item", item: null })} disabled={summary.balance <= 0} title={summary.balance <= 0 ? "No savings to withdraw" : undefined}>
              − Withdraw for item
            </button>
          )}
        </div>
      </div>

      <div className={ui.stats}>
        <div className={ui.stat}><span>Balance available</span><b>{formatDiamonds(summary.balance)} 💎</b></div>
        <div className={ui.stat}><span>Total saved (before tax)</span><b>{formatDiamonds(summary.total_deposited)} 💎</b></div>
        <div className={ui.stat}><span>Taxes paid</span><b>{formatDiamonds(summary.total_tax)} 💎</b></div>
        <div className={ui.stat}><span>Withdrawn (diamonds)</span><b>{formatDiamonds(summary.total_withdrawn ?? 0)} 💎</b></div>
        <div className={ui.stat}><span>Spent on items</span><b>{formatDiamonds(summary.total_spent)} 💎</b></div>
        <div className={ui.stat}><span>Items (free · assigned · sold)</span><b>{count("free")} · {count("assigned")} · {count("sold")}</b></div>
      </div>

      <div className={ui.tabs} role="tablist">
        <button role="tab" aria-selected={tab === "savings"} className={`${ui.tab} ${tab === "savings" ? ui.tabActive : ""}`} onClick={() => setTab("savings")}>Savings</button>
        <button role="tab" aria-selected={tab === "items"} className={`${ui.tab} ${tab === "items" ? ui.tabActive : ""}`} onClick={() => setTab("items")}>Items</button>
      </div>

      <div className={ui.card}>
        <div className={ui.cardHeader}>
          <h2 className={ui.sectionTitle}>{tab === "savings" ? "Statement (deposits & diamond withdrawals)" : "Items bought from savings"}</h2>
          <div className={styles.filters}>
            {tab === "savings" && (
              <select className={`${ui.select} ${ui.inputSm}`} style={{ width: "auto" }} value={movement} onChange={(e) => setMovement(e.target.value)} aria-label="Filter by movement">
                {MOVEMENT_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>
            )}
            {tab === "items" && (
              <select className={`${ui.select} ${ui.inputSm}`} style={{ width: "auto" }} value={itemStatus} onChange={(e) => setItemStatus(e.target.value)} aria-label="Filter by status">
                {ITEM_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>
            )}
            <input className={`${ui.input} ${ui.inputSm} ${styles.filterSearch}`} placeholder={tab === "savings" ? "Search member / notes…" : "Search item / member…"} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
          </div>
        </div>

        {error && <div className={ui.banner}>{error}</div>}

        {loading ? (
          <p className={ui.muted}>Loading…</p>
        ) : tab === "savings" ? (
          visibleStatement.length === 0 ? (
            <p className={ui.muted}>No savings found.</p>
          ) : (
            <div className={ui.tableWrapper}>
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Description</th>
                    <th>Taxes</th>
                    <th className={ui.num}>Credit</th>
                    <th className={ui.num}>Debit</th>
                    <th className={ui.num}>Balance</th>
                    <th>Notes</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {visibleStatement.map((row) => {
                    const r = row.record;
                    const taxText = r.taxes.length ? r.taxes.map((t) => `${t.name} ${t.percent}%`).join(" · ") : "–";
                    return row.kind === "credit" ? (
                      <tr key={row.key}>
                        <td>{formatShortDate(r.saving_date)}</td>
                        <td>
                          Deposit · <b>{r.member.ign}</b>
                          {r.tax_total > 0 && <div className={ui.muted} style={{ fontSize: 12 }}>{formatDiamonds(r.amount)} before tax</div>}
                        </td>
                        <td>{taxText}</td>
                        <td className={`${ui.num} ${styles.credit}`}><b>+{formatDiamonds(row.credit)}</b></td>
                        <td className={ui.num} />
                        <td className={ui.num}>{formatDiamonds(row.balance)}</td>
                        <td>{r.note ?? ""}</td>
                        <td>
                          <div className={styles.rowActions}>
                            <button className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setModal({ type: "saving", saving: r })}>Edit</button>
                            <button className={`${ui.btnDanger} ${ui.btnSm}`} onClick={() => setModal({ type: "deleteSaving", saving: r })}>Delete</button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <tr key={row.key}>
                        <td>{formatShortDate(r.withdrawal_date)}</td>
                        <td>
                          Withdrawal{r.created_by ? <span className={ui.muted}> · by {r.created_by}</span> : null}
                          {r.tax_total > 0 && <div className={ui.muted} style={{ fontSize: 12 }}>{formatDiamonds(r.after_tax)} received after tax</div>}
                        </td>
                        <td>{taxText}</td>
                        <td className={ui.num} />
                        <td className={`${ui.num} ${styles.debit}`}><b>−{formatDiamonds(row.debit)}</b></td>
                        <td className={ui.num}>{formatDiamonds(row.balance)}</td>
                        <td>{r.note}</td>
                        <td>
                          {isSuperAdmin && (
                            <div className={styles.rowActions}>
                              <button className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setModal({ type: "withdrawal", withdrawal: r })}>Edit</button>
                              <button className={`${ui.btnDanger} ${ui.btnSm}`} onClick={() => setModal({ type: "deleteWithdrawal", withdrawal: r })}>Delete</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : visibleItems.length === 0 ? (
          <p className={ui.muted}>No items found.</p>
        ) : (
          <div className={ui.tableWrapper}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th>Purchased</th>
                  <th>Item</th>
                  <th className={ui.num}>Cost</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((item) => (
                  <tr key={item.id}>
                    <td>{formatShortDate(item.purchased_at)}</td>
                    <td><b>{item.name}</b></td>
                    <td className={ui.num}>{formatDiamonds(item.cost)}</td>
                    <td>
                      <span className={`${ui.badge} ${styles[`status_${item.status}`]}`}>{item.status_label}</span>
                      {item.assignee_inactive && <span className={styles.warn} title="This member left the clan or is inactive. Release the item to make it Free.">⚠ not in clan / inactive</span>}
                      {item.status === "sold" && item.sold_at && <div className={ui.muted} style={{ fontSize: 12 }}>on {formatShortDate(item.sold_at)}{item.sold_note ? ` · ${item.sold_note}` : ""}</div>}
                    </td>
                    <td>{item.note ?? ""}</td>
                    <td>
                      <div className={styles.rowActions}>
                        {item.status !== "sold" && (
                          <button className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setModal({ type: "assign", item })}>{item.status === "assigned" ? "Reassign" : "Assign"}</button>
                        )}
                        {item.status === "assigned" && (
                          <button className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setModal({ type: "release", item })}>Release</button>
                        )}
                        {item.status !== "sold" && (
                          <button className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setModal({ type: "sell", item })}>Sell</button>
                        )}
                        <button className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setModal({ type: "history", item })}>History</button>
                        <button className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setModal({ type: "item", item })}>Edit</button>
                        {item.status !== "sold" && (
                          <button className={`${ui.btnDanger} ${ui.btnSm}`} onClick={() => setModal({ type: "deleteItem", item })}>Remove</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className={ui.hint}>
        Balance available = all saving records (after the ticked taxes) − diamond withdrawals − the cost of items. The statement&apos;s Balance column only counts deposits and diamond withdrawals; item purchases are listed in the Items tab. Only a superadmin can withdraw diamonds. Selling an item only changes its status; the diamonds are not returned to the balance. Removing an item undoes the purchase and returns its cost.
      </p>

      {modal?.type === "saving" && <SavingFormModal saving={modal.saving} clan={clan} members={clanMembers} taxes={taxes} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === "withdrawal" && <WithdrawalFormModal withdrawal={modal.withdrawal} clan={clan} taxes={taxes} balance={summary.balance} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === "item" && <ItemFormModal item={modal.item} clan={clan} members={clanMembers} balance={summary.balance} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === "assign" && <AssignModal item={modal.item} members={clanMembers} onClose={() => setModal(null)} onSaved={saved} />}
      {(modal?.type === "release" || modal?.type === "sell") && <ItemActionModal item={modal.item} action={modal.type} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === "history" && <HistoryModal item={modal.item} onClose={() => setModal(null)} />}
      {modal?.type === "deleteSaving" && (
        <ConfirmModal title="Delete this saving?" message={`${formatDiamonds(modal.saving.after_tax)} saved by ${modal.saving.member.ign} is removed from the balance.`} confirmLabel="Delete" danger busy={busy} onConfirm={runDelete} onClose={() => setModal(null)} />
      )}
      {modal?.type === "deleteWithdrawal" && (
        <ConfirmModal title="Delete this withdrawal?" message={`${formatDiamonds(modal.withdrawal.amount)} withdrawn for "${modal.withdrawal.note}" goes back to the balance.`} confirmLabel="Delete" danger busy={busy} onConfirm={runDelete} onClose={() => setModal(null)} />
      )}
      {modal?.type === "deleteItem" && (
        <ConfirmModal title="Remove this item?" message={`"${modal.item.name}" is removed and its cost of ${formatDiamonds(modal.item.cost)} goes back to the balance. Use Sell instead if the item was sold.`} confirmLabel="Remove" danger busy={busy} onConfirm={runDelete} onClose={() => setModal(null)} />
      )}
    </div>
  );
}
