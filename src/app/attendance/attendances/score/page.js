"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/attendanceApi";
import { isClanAdmin, useAdminProfile } from "@/lib/adminProfile";
import { getGearScore } from "@/lib/gearScore";
import { formatWeek } from "@/lib/weeks";
import ui from "../../components/attendance-ui.module.css";

const MAX_WEEKS = 52;

const format = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

export default function TotalScorePage() {
  const [clans, setClans] = useState([]);
  const [formulas, setFormulas] = useState(null);
  const [setupError, setSetupError] = useState("");
  const [clanId, setClanId] = useState("");
  const [weeksInput, setWeeksInput] = useState("3");
  const [includeCurrent, setIncludeCurrent] = useState(false);
  const [multiplierInput, setMultiplierInput] = useState("1");
  const [result, setResult] = useState({ key: "", data: null, error: "" });

  useEffect(() => {
    Promise.all([apiFetch("/api/clans"), apiFetch("/api/gear-score-formulas")])
      .then(([clanList, formulaList]) => {
        setClans(clanList);
        setFormulas(formulaList);
      })
      .catch((err) => setSetupError(err.message));
  }, []);

  // A clan admin only works with their own clan (the API enforces it too).
  const profile = useAdminProfile();
  const restricted = isClanAdmin(profile);
  const visibleClans = profile === undefined ? [] : restricted ? clans.filter((c) => c.id === profile.clan_id) : clans;
  const effectiveClanId = clanId || (visibleClans[0] ? String(visibleClans[0].id) : "");

  const weekCount = Number(weeksInput);
  const weeksValid = Number.isInteger(weekCount) && weekCount >= 1 && weekCount <= MAX_WEEKS;
  const multiplier = Number(multiplierInput);
  const multiplierValid = multiplierInput.trim() !== "" && Number.isFinite(multiplier) && multiplier >= 0;

  const query =
    effectiveClanId && weeksValid
      ? `clan_id=${effectiveClanId}&weeks=${weekCount}&include_current=${includeCurrent ? 1 : 0}`
      : "";

  useEffect(() => {
    if (!query) return undefined;
    let stale = false;
    apiFetch(`/api/attendances/score-summary?${query}`)
      .then((data) => !stale && setResult({ key: query, data, error: "" }))
      .catch((err) => !stale && setResult({ key: query, data: null, error: err.message }));
    return () => {
      stale = true;
    };
  }, [query]);

  const loading = Boolean(query) && result.key !== query;
  const data = query && !loading ? result.data : null;
  const error = setupError || (query && !loading ? result.error : "");

  let rows = [];
  if (data && formulas && multiplierValid) {
    rows = data.members
      .map((m) => {
        const gear = getGearScore(m, formulas);
        const gearPoints = gear * multiplier;
        return { ...m, gear, gearPoints, total: Math.round((m.points + gearPoints) * 100) / 100 };
      })
      .sort((a, b) => b.total - a.total || a.ign.localeCompare(b.ign));
    rows.forEach((row, i) => {
      row.rank = i > 0 && row.total === rows[i - 1].total ? rows[i - 1].rank : i + 1;
    });
  }

  return (
    <div className={ui.page}>
      <div className={ui.header}>
        <div>
          <Link href="/attendance/attendances" className={ui.backLink}>← Attendances</Link>
          <h1 className={ui.title}>Total Score</h1>
          <p className={ui.subtitle}>Attendance points (including PVP) over the chosen weeks, plus gear score × multiplier</p>
        </div>
      </div>

      <div className={ui.card}>
        <div className={ui.inlineForm}>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="score-clan">Clan</label>
            <select id="score-clan" className={ui.select} value={effectiveClanId} onChange={(e) => setClanId(e.target.value)} disabled={restricted}>
              {visibleClans.length === 0 && <option value="">No clans available</option>}
              {visibleClans.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="score-weeks">Weeks back</label>
            <input id="score-weeks" type="number" min="1" max={MAX_WEEKS} step="1" className={ui.input} value={weeksInput} onChange={(e) => setWeeksInput(e.target.value)} />
          </div>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="score-multiplier">Gear score multiplier</label>
            <input id="score-multiplier" type="number" min="0" step="any" className={ui.input} value={multiplierInput} onChange={(e) => setMultiplierInput(e.target.value)} />
          </div>
          <label className={ui.muted} style={{ display: "flex", gap: 6, alignItems: "center", paddingBottom: 9 }}>
            <input type="checkbox" checked={includeCurrent} onChange={(e) => setIncludeCurrent(e.target.checked)} />
            Include this week
          </label>
        </div>
        {!weeksValid && <p className={ui.errorText}>Weeks back must be a whole number from 1 to {MAX_WEEKS}.</p>}
        {!multiplierValid && <p className={ui.errorText}>Gear score multiplier must be 0 or more.</p>}
      </div>

      <div className={ui.card}>
        {error ? (
          <div className={ui.banner}>{error}</div>
        ) : loading ? (
          <p className={ui.muted}>Loading…</p>
        ) : !data || !formulas || !multiplierValid ? (
          <p className={ui.muted}>Nothing to show.</p>
        ) : rows.length === 0 ? (
          <p className={ui.muted}>This clan has no active members.</p>
        ) : (
          <div className={ui.tableWrapper}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Member</th>
                  <th className={ui.num}>Total</th>
                  {data.weeks.map((w) => (
                    <th key={w.week_start} className={ui.num} title={w.attendances.map((a) => a.name).join(", ") || "No attendance this week"}>
                      {formatWeek(w.week_start, w.week_end)}{w.is_current ? " (now)" : ""}
                    </th>
                  ))}
                  <th className={ui.num}>Points</th>
                  <th className={ui.num}>PVP incl.</th>
                  <th className={ui.num}>Gear Score</th>
                  <th className={ui.num}>Gear × {format(multiplier)}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.member_id}>
                    <td className={ui.mutedCell}>{row.rank}</td>
                    <td><b>{row.ign}</b></td>
                    <td className={ui.num}><b>{format(row.total)}</b></td>
                    {row.weekly.map((points, i) => (
                      <td key={data.weeks[i].week_start} className={ui.num}>{points === null ? "—" : format(points)}</td>
                    ))}
                    <td className={ui.num}>{format(row.points)}</td>
                    <td className={ui.num}>{format(row.pvp_points)}</td>
                    <td className={ui.num}>{format(Math.round(row.gear))}</td>
                    <td className={ui.num}>{format(row.gearPoints)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
