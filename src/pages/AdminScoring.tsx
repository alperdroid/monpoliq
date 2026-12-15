import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { FROZEN_MODEL } from '@/lib/scoring-provenance';
import { ensureBackendMode, functionError } from '@/lib/api/backend-modes';

/**
 * Admin page for the switch from Gemini scoring to the frozen scorer.
 * Every write goes through the sentiment-analysis edge function, which checks that the
 * signed-in user's email is listed in the ADMIN_EMAILS secret. This page only reads
 * data directly (the scorer_comparison view).
 */

interface CmpRow {
  id: string; bank: string; source: string; item_date: string; title: string; url: string | null;
  net_score: number; frozen_score: number | null; ai_score: number | null; disagreement: boolean | null;
  scorer_model: string | null; n_sentences: number | null;
}
interface Status { scorer_mode: string; member_source: string; gemini_key_present: boolean }
type Bank = 'both' | 'fed' | 'ecb';
interface Progress { scored: number; skipped: number; offset: number; done: boolean }
interface RemarkRow {
  id: string; bank: string; date: string; title: string; speaker?: string | null; status: string;
  verified?: boolean; via?: string; url?: string; reason?: string; sentences?: number;
}

const PAGE = 1000;
const isSep = (r: CmpRow) => /fomc sep|summary of economic projections/i.test(`${r.source} ${r.title}`);
const isAiRemark = (r: CmpRow) => r.source === 'GC Member Remark' || r.source === 'Fed Official Remark';

function pearson(x: number[], y: number[]): number | null {
  const n = x.length;
  if (n < 3) return null;
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
const fmt = (v: number | null | undefined, d = 3) => (v == null || Number.isNaN(v) ? '—' : v.toFixed(d));

async function loadComparison(): Promise<CmpRow[]> {
  const rows: CmpRow[] = [];
  for (let from = 0; from < 50_000; from += PAGE) {
    const { data, error } = await supabase
      .from('scorer_comparison' as never)
      .select('id,bank,source,item_date,title,url,net_score,frozen_score,ai_score,disagreement,scorer_model,n_sentences')
      .order('item_date', { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as CmpRow[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export default function AdminScoring() {
  const { user } = useAuth();
  const [status, setStatus] = useState<Status | null>(null);
  const [statusErr, setStatusErr] = useState<string | null>(null);
  const [rows, setRows] = useState<CmpRow[]>([]);
  const [rowsErr, setRowsErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [bank, setBank] = useState<Bank>('both');
  const [apply, setApply] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const [runErr, setRunErr] = useState<string | null>(null);
  const stopRef = useRef(false);

  const [rmBank, setRmBank] = useState<Bank>('both');
  const [rmApply, setRmApply] = useState(false);
  const [rmRecheck, setRmRecheck] = useState(false);
  const [rmConfirm, setRmConfirm] = useState(false);
  const [rmRunning, setRmRunning] = useState(false);
  const [rmRows, setRmRows] = useState<RemarkRow[]>([]);
  const [rmErr, setRmErr] = useState<string | null>(null);
  const rmStop = useRef(false);

  const [fedRows, setFedRows] = useState<{ bank: string; url: string; result: string; speaker?: string; title?: string; date?: string; words?: number; note?: string }[] | null>(null);
  const [fedBusy, setFedBusy] = useState(false);
  const [fedErr, setFedErr] = useState<string | null>(null);
  const runFedReport = async () => {
    setFedBusy(true); setFedErr(null);
    const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'fed-speeches-report', per_source: 4 } });
    if (error) setFedErr(String(error.message || error)); else setFedRows(data?.rows ?? []);
    setFedBusy(false);
  };

  type BbRow = { id: string; date: string; title: string; keep: boolean; reason: string; url?: string; part: string };
  const [bbRows, setBbRows] = useState<BbRow[] | null>(null);
  const [bbApply, setBbApply] = useState(false);
  const [bbConfirm, setBbConfirm] = useState(false);
  const [bbBusy, setBbBusy] = useState(false);
  const [bbErr, setBbErr] = useState<string | null>(null);
  // Speaker calibration of the stored history
  const [rcApply, setRcApply] = useState(false);
  const [rcConfirm, setRcConfirm] = useState(false);
  const [rcBusy, setRcBusy] = useState(false);
  const [rcLog, setRcLog] = useState<Record<string, unknown>[]>([]);
  const [rcErr, setRcErr] = useState<string | null>(null);
  const runRecalibrate = async () => {
    setRcConfirm(false); setRcBusy(true); setRcErr(null); setRcLog([]);
    try {
      await ensureBackendMode('recalibrate-history');
      for (const bank of ['fed', 'ecb']) {
        let offset: number | null = 0;
        while (offset != null) {
          const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'recalibrate-history', bank, apply: rcApply, offset, limit: 200 } });
          if (error || data?.error) throw new Error(await functionError(error, data));
          const res = data?.result?.[bank.toUpperCase()] ?? {};
          setRcLog(l => [...l, res]);
          // a dry run reports everything in its first page; apply walks the pages
          offset = rcApply ? (res.next_offset ?? null) : null;
        }
      }
    } catch (e) { setRcErr(String((e as Error).message || e)); }
    setRcBusy(false);
  };
  // FOMC dissent history rebuilt from the statements
  const [dsApply, setDsApply] = useState(false);
  const [dsConfirm, setDsConfirm] = useState(false);
  const [dsBusy, setDsBusy] = useState(false);
  const [dsResult, setDsResult] = useState<Record<string, unknown> | null>(null);
  const [dsErr, setDsErr] = useState<string | null>(null);
  // Data releases stored with a blended surprise: back to their level score
  const [slApply, setSlApply] = useState(false);
  const [slConfirm, setSlConfirm] = useState(false);
  const [slBusy, setSlBusy] = useState(false);
  const [slResult, setSlResult] = useState<Record<string, unknown> | null>(null);
  const [slErr, setSlErr] = useState<string | null>(null);
  const runStatLevels = async () => {
    setSlConfirm(false); setSlBusy(true); setSlErr(null); setSlResult(null);
    try { await ensureBackendMode('restore-stat-levels'); } catch (e) { setSlErr((e as Error).message); setSlBusy(false); return; }
    const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'restore-stat-levels', apply: slApply } });
    if (error || data?.error) setSlErr(await functionError(error, data));
    setSlResult(data ?? null);
    setSlBusy(false);
  };
  // Data-release history (2017 on): US from FRED first releases, euro area from Eurostat before the live feed
  const [dhApply, setDhApply] = useState(false);
  const [dhConfirm, setDhConfirm] = useState<null | 'fred' | 'eurostat' | 'eurostat-gdp'>(null);
  const [dhBusy, setDhBusy] = useState(false);
  const [dhLog, setDhLog] = useState<Record<string, unknown>[]>([]);
  const [dhErr, setDhErr] = useState<string | null>(null);
  const runDataHistory = async (which: 'fred' | 'eurostat' | 'eurostat-gdp') => {
    setDhConfirm(null); setDhBusy(true); setDhErr(null); setDhLog([]);
    try {
      const mode = which === 'fred' ? 'backfill-fred' : 'backfill-eurostat';
      await ensureBackendMode(mode);
      // up to where the stored releases start (US 2025, euro area 2026); a few years per call keeps each run short.
      // eurostat-gdp: the euro-area GDP releases the live feed lost in 2026 (same-day releases were read as one), only where
      // no GDP print is stored within 45 days
      const today = new Date().toISOString().slice(0, 10);
      const chunks = which === 'fred'
        ? [['2017-01-01', '2019-12-31'], ['2020-01-01', '2022-12-31'], ['2023-01-01', '2024-12-31']]
        : which === 'eurostat' ? [['2017-01-01', '2025-12-31']] : [['2026-01-01', today]];
      const extra = which === 'eurostat-gdp' ? { metrics: ['GDP'], gaps_only: true } : {};
      for (const [from, to] of chunks) {
        const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode, from, to, apply: dhApply, ...extra } });
        if (error || data?.error) throw new Error(`${from}–${to}: ${await functionError(error, data)}`);
        setDhLog(l => [...l, data]);
      }
    } catch (e) {
      setDhErr((e as Error).message);
    } finally {
      setDhBusy(false);
    }
  };
  // FOMC minutes stored on their meeting day: moved to the day they were released
  const [mnApply, setMnApply] = useState(false);
  const [mnConfirm, setMnConfirm] = useState(false);
  const [mnBusy, setMnBusy] = useState(false);
  const [mnResult, setMnResult] = useState<Record<string, unknown> | null>(null);
  const [mnErr, setMnErr] = useState<string | null>(null);
  const runRedateMinutes = async () => {
    setMnConfirm(false); setMnBusy(true); setMnErr(null); setMnResult(null);
    try {
      await ensureBackendMode('redate-fomc-minutes');
      const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'redate-fomc-minutes', apply: mnApply } });
      if (error || data?.error) throw new Error(await functionError(error, data));
      setMnResult(data ?? null);
    } catch (e) {
      setMnErr((e as Error).message);
    } finally {
      setMnBusy(false);
    }
  };
  // Rows filed in the wrong place: surveys/data notices stored as communications, speeches by non-voting acting governors
  const [mfApply, setMfApply] = useState(false);
  const [mfConfirm, setMfConfirm] = useState(false);
  const [mfBusy, setMfBusy] = useState(false);
  const [mfResult, setMfResult] = useState<Record<string, unknown> | null>(null);
  const [mfErr, setMfErr] = useState<string | null>(null);
  const runMisfiled = async () => {
    setMfConfirm(false); setMfBusy(true); setMfErr(null); setMfResult(null);
    try {
      await ensureBackendMode('fix-misfiled');
      const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'fix-misfiled', apply: mfApply } });
      if (error || data?.error) throw new Error(await functionError(error, data));
      setMfResult(data ?? null);
    } catch (e) { setMfErr((e as Error).message); }
    setMfBusy(false);
  };
  // SEP history: every SEP since 2017 read and scored from the Fed's own tables (no AI)
  const [spApply, setSpApply] = useState(false);
  const [spConfirm, setSpConfirm] = useState(false);
  const [spBusy, setSpBusy] = useState(false);
  const [spResult, setSpResult] = useState<Record<string, unknown> | null>(null);
  const [spErr, setSpErr] = useState<string | null>(null);
  const runSepHistory = async () => {
    setSpConfirm(false); setSpBusy(true); setSpErr(null); setSpResult(null);
    try {
      await ensureBackendMode('backfill-sep-history');
      const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'backfill-sep-history', apply: spApply } });
      if (error || data?.error) throw new Error(await functionError(error, data));
      setSpResult(data ?? null);
    } catch (e) { setSpErr((e as Error).message); }
    setSpBusy(false);
  };
  // Layer 1 tags for communications stored before Layer 1 existed
  const [rtApply, setRtApply] = useState(false);
  const [rtConfirm, setRtConfirm] = useState(false);
  const [rtBusy, setRtBusy] = useState(false);
  const [rtLog, setRtLog] = useState<Record<string, unknown>[]>([]);
  const [rtErr, setRtErr] = useState<string | null>(null);
  const runRetag = async () => {
    setRtConfirm(false); setRtBusy(true); setRtErr(null); setRtLog([]);
    try {
      await ensureBackendMode('retag-relevance');
      for (const bank of ['fed', 'ecb']) {
        let offset: number | null = 0;
        // a page reads up to 8 texts (each fetch can take seconds); both a dry run and apply walk every page
        while (offset != null) {
          const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'retag-relevance', bank, apply: rtApply, offset, limit: 8 } });
          if (error || data?.error) throw new Error(await functionError(error, data));
          const res = (data?.result ?? {}) as Record<string, unknown>;
          setRtLog(l => [...l, res]);
          offset = (res.next_offset as number | null) ?? null;
        }
      }
    } catch (e) { setRtErr(String((e as Error).message || e)); }
    setRtBusy(false);
  };
  // History backfill (2017 on), from each bank's own records
  const [ehBank, setEhBank] = useState<'ecb' | 'fed'>('ecb');
  // 'site': the bank's own records (Board / Executive Board, decisions); 'bis': BIS archive (euro-area governors, New York Fed
  // president); 'fraser': FRASER (the other Reserve Bank presidents, in their voting years; Fed only)
  const [ehSource, setEhSource] = useState<'site' | 'bis' | 'fraser'>('site');
  const ehMode = ehSource === 'site' ? `backfill-${ehBank}-history` : `backfill-${ehSource}-history`;
  const ehTag = ehSource === 'site' ? `backfill:${ehBank}-history` : `backfill:${ehSource}-history`;
  const thisYear = new Date().getUTCFullYear();
  const [ehFrom, setEhFrom] = useState(2019);
  const [ehTo, setEhTo] = useState(thisYear);
  const [ehApply, setEhApply] = useState(false);
  const [ehConfirm, setEhConfirm] = useState(false);
  const [ehBusy, setEhBusy] = useState(false);
  const [ehLog, setEhLog] = useState<Record<string, unknown>[]>([]);
  const [ehErr, setEhErr] = useState<string | null>(null);
  const runEcbHistory = async () => {
    setEhConfirm(false); setEhBusy(true); setEhErr(null); setEhLog([]);
    try {
      await ensureBackendMode(ehMode);
      for (let year = ehFrom; year <= ehTo; year++) {
        let offset: number | null = 0;
        while (offset != null) {
          const { data, error } = await supabase.functions.invoke('sentiment-analysis', {
            body: { mode: ehMode, bank: ehBank, year, apply: ehApply, offset, limit: ehApply ? (ehSource === 'bis' ? 25 : ehSource === 'fraser' ? 15 : 10) : 6 },
          });
          if (error || data?.error) throw new Error(`${year}: ${await functionError(error, data)}`);
          setEhLog(l => [...l, data]);
          // a dry run reports the whole year and scores a sample; apply walks the year page by page
          offset = ehApply ? (data?.next_offset ?? null) : null;
        }
      }
    } catch (e) { setEhErr(String((e as Error).message || e)); }
    setEhBusy(false);
  };
  const runDissents = async () => {
    setDsConfirm(false); setDsBusy(true); setDsErr(null); setDsResult(null);
    const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'rebuild-dissents', apply: dsApply } });
    if (error || data?.error) setDsErr(await functionError(error, data));
    setDsResult(data ?? null);
    setDsBusy(false);
  };
  const runBundesbank = async () => {
    setBbConfirm(false); setBbBusy(true); setBbErr(null); setBbRows([]);
    const acc: BbRow[] = [];
    try {
      let offset: number | null = 0;
      while (offset !== null) {
        const { data, error } = await supabase.functions.invoke('sentiment-analysis', {
          body: { mode: 'bundesbank-check', part: 'bundesbank', apply: bbApply, offset, limit: 20 },
        });
        if (error) throw error;
        acc.push(...((data?.rows ?? []) as Omit<BbRow, 'part'>[]).map(r => ({ ...r, part: 'Bundesbank feed' })));
        setBbRows([...acc]);
        offset = data?.next_offset ?? null;
      }
      const { data, error } = await supabase.functions.invoke('sentiment-analysis', {
        body: { mode: 'bundesbank-check', part: 'bis', apply: bbApply },
      });
      if (error) throw error;
      acc.push(...((data?.rows ?? []) as Omit<BbRow, 'part'>[]).map(r => ({ ...r, part: 'BIS copy' })));
      setBbRows([...acc]);
    } catch (e) { setBbErr(String((e as Error).message || e)); }
    setBbBusy(false);
  };

  const [probing, setProbing] = useState(false);
  const [probe, setProbe] = useState<Record<string, unknown>[] | null>(null);
  const [probeErr, setProbeErr] = useState<string | null>(null);
  const runProbe = async () => {
    setProbing(true); setProbeErr(null);
    const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'probe-member-sources' } });
    if (error) setProbeErr(String(error.message || error)); else setProbe((data?.result ?? []) as Record<string, unknown>[]);
    setProbing(false);
  };

  const refresh = useCallback(async () => {
    setLoading(true); setRowsErr(null);
    try { setRows(await loadComparison()); } catch (e) { setRowsErr(String((e as Error).message || e)); }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!user) return;
    supabase.functions.invoke('sentiment-analysis', { body: { mode: 'scoring-status' } }).then(({ data, error }) => {
      if (error) setStatusErr('Not authorised, or the function is unreachable. Your email must be listed in the ADMIN_EMAILS secret.');
      else setStatus(data as Status);
    });
    refresh();
  }, [user, refresh]);

  const runBackfill = async () => {
    setConfirmOpen(false); setRunning(true); setRunErr(null); stopRef.current = false;
    const acc: Record<string, Progress> = {};
    let offset = 0;
    try {
      while (!stopRef.current) {
        const { data, error } = await supabase.functions.invoke('sentiment-analysis', {
          body: { mode: 'rescore-frozen', bank, offset, limit: 20, apply },
        });
        if (error) { setRunErr(String(error.message || error)); break; }
        const result = (data?.result ?? {}) as Record<string, { scored: number; skipped: number; next_offset: number | null }>;
        for (const [b, r] of Object.entries(result)) {
          const prev = acc[b] ?? { scored: 0, skipped: 0, offset: 0, done: false };
          acc[b] = { scored: prev.scored + r.scored, skipped: prev.skipped + r.skipped, offset: r.next_offset ?? prev.offset, done: r.next_offset === null };
        }
        setProgress({ ...acc });
        const next = Object.values(result).map(r => r.next_offset).filter((n): n is number => n !== null);
        if (next.length === 0) break;
        offset = Math.max(...next);
      }
    } catch (e) { setRunErr(String((e as Error).message || e)); }
    setRunning(false);
    refresh();
  };

  // One bank at a time with small pages: each remark may need a news search (rate-limited to one per 5 s).
  const runResolve = async () => {
    setRmConfirm(false); setRmRunning(true); setRmErr(null); setRmRows([]); rmStop.current = false;
    const acc: RemarkRow[] = [];
    try {
      for (const b of rmBank === 'both' ? ['fed', 'ecb'] : [rmBank]) {
        let offset: number | null = 0;
        while (offset !== null && !rmStop.current) {
          const { data, error } = await supabase.functions.invoke('sentiment-analysis', {
            body: { mode: 'resolve-remarks', bank: b, offset, limit: 4, apply: rmApply, recheck: rmRecheck },
          });
          if (error) { setRmErr(String(error.message || error)); rmStop.current = true; break; }
          const r = (data?.result?.[b.toUpperCase()] ?? {}) as { rows?: Omit<RemarkRow, 'bank'>[]; next_offset?: number | null; error?: string };
          if (r.error) { setRmErr(r.error); break; }
          acc.push(...(r.rows ?? []).map(x => ({ ...x, bank: b.toUpperCase() })));
          setRmRows([...acc]);
          offset = r.next_offset ?? null;
        }
      }
    } catch (e) { setRmErr(String((e as Error).message || e)); }
    setRmRunning(false);
  };
  const rmCounts = useMemo(() => ({
    verified: rmRows.filter(r => r.verified).length,
    notVerified: rmRows.filter(r => !r.verified).length,
  }), [rmRows]);

  const stats = useMemo(() => {
    const byBank = (b: string) => rows.filter(r => r.bank === b);
    return (['FED', 'ECB'] as const).map(b => {
      const all = byBank(b);
      const pairs = all.filter(r => r.frozen_score != null && r.ai_score != null && !isSep(r));
      const x = pairs.map(r => r.frozen_score as number), y = pairs.map(r => r.ai_score as number);
      const mae = pairs.length ? pairs.reduce((a, r) => a + Math.abs((r.frozen_score as number) - (r.ai_score as number)), 0) / pairs.length : null;
      const dis = pairs.filter(r => Math.sign(r.frozen_score as number) !== Math.sign(r.ai_score as number)
        && Math.abs(r.frozen_score as number) > 0.2 && Math.abs(r.ai_score as number) > 0.2).length;
      return {
        bank: b, total: all.length,
        withFrozen: all.filter(r => r.frozen_score != null).length,
        published: all.filter(r => r.scorer_model === FROZEN_MODEL).length,
        sep: all.filter(isSep).length,
        bis: all.filter(r => r.source === 'Member Speech (BIS)').length,
        fedSite: all.filter(r => r.source === 'Member Speech (Fed site)').length,
        aiRemarks: all.filter(isAiRemark).length,
        n: pairs.length, corr: pearson(x, y), mae, disRate: pairs.length ? dis / pairs.length : null, pairs,
      };
    });
  }, [rows]);

  const modeInUse = useMemo(() => {
    const recent = rows.filter(r => !isSep(r)).slice(0, 20).map(r => r.scorer_model || 'none');
    const counts = recent.reduce<Record<string, number>>((a, m) => ({ ...a, [m]: (a[m] || 0) + 1 }), {});
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [rows]);

  const topDisagreements = useMemo(() => rows
    .filter(r => r.frozen_score != null && r.ai_score != null && !isSep(r))
    .map(r => ({ ...r, gap: Math.abs((r.frozen_score as number) - (r.ai_score as number)) }))
    .sort((a, b) => b.gap - a.gap).slice(0, 20), [rows]);

  if (!user) {
    return (
      <div className="max-w-2xl space-y-3">
        <h1 className="text-lg font-semibold">Scoring migration</h1>
        <p className="text-sm text-muted-foreground">Please <Link to="/login" className="text-primary underline">sign in</Link> with an admin account.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-primary" />
        <h1 className="text-lg font-semibold">Scoring migration</h1>
      </div>

      {/* 3a — status */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Status</h2>
        {statusErr ? <p className="text-sm text-destructive">{statusErr}</p> : (
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span>SCORER_MODE: <span className="font-mono">{status?.scorer_mode ?? '…'}</span></span>
            <span>MEMBER_SOURCE: <span className="font-mono">{status?.member_source ?? '…'}</span></span>
            <span>Gemini key (scraping, SEP): <span className="font-mono">{status ? (status.gemini_key_present ? 'present' : 'missing') : '…'}</span></span>
            <span>Scorer in use on the 20 newest texts: <span className="font-mono">{modeInUse ?? '…'}</span></span>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted-foreground"><tr className="text-left">
              <th className="py-1 pr-3">Bank</th><th className="pr-3">Communications</th><th className="pr-3">With frozen score</th>
              <th className="pr-3">Published by frozen scorer</th><th className="pr-3">SEP</th><th className="pr-3">BIS speeches</th>
              <th className="pr-3">Fed-site speeches</th><th>AI-found remarks</th>
            </tr></thead>
            <tbody>{stats.map(s => (
              <tr key={s.bank} className="border-t border-border font-mono">
                <td className="py-1 pr-3 font-sans font-medium">{s.bank}</td><td className="pr-3">{s.total}</td><td className="pr-3">{s.withFrozen}</td>
                <td className="pr-3">{s.published}</td><td className="pr-3">{s.sep}</td><td className="pr-3">{s.bis}</td>
                <td className="pr-3">{s.fedSite}</td><td>{s.aiRemarks}</td>
              </tr>))}
            </tbody>
          </table>
        </div>
        {rowsErr && <p className="text-xs text-destructive">Could not read scorer_comparison: {rowsErr}</p>}
        <Button size="sm" variant="outline" onClick={refresh} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</Button>
      </section>

      {/* 3b — backfill */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Backfill stored history with the frozen scorer</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          Unchecked: writes the frozen score next to the existing one (nothing published changes).
          Checked: overwrites the published score, label and the three dimensions, and keeps the previous
          Gemini score for reference. SEP rows are always skipped. Each call re-reads up to 20 source pages per bank.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex gap-1.5">
            {(['both', 'fed', 'ecb'] as const).map(b => (
              <Button key={b} size="sm" variant={bank === b ? 'default' : 'outline'} className="h-7 text-xs" disabled={running} onClick={() => setBank(b)}>
                {b.toUpperCase()}
              </Button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={apply} disabled={running} onCheckedChange={v => setApply(v === true)} />
            Apply (overwrite published scores)
          </label>
          {!running
            ? <Button size="sm" onClick={() => setConfirmOpen(true)}>Run</Button>
            : <Button size="sm" variant="destructive" onClick={() => { stopRef.current = true; }}>Stop after current batch</Button>}
        </div>
        {Object.keys(progress).length > 0 && (
          <div className="text-xs font-mono space-y-0.5">
            {Object.entries(progress).map(([b, p]) => (
              <div key={b}>{b}: scored {p.scored} · skipped {p.skipped} · offset {p.offset}{p.done ? ' · done' : running ? ' · running' : ''}</div>
            ))}
          </div>
        )}
        {runErr && <p className="text-xs text-destructive">{runErr} — if calls time out, the batch size is too large for the function time limit.</p>}
      </section>

      {/* Bundesbank items: keep only English items by the President */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Bundesbank items: check</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          The Bundesbank feed covers its whole board and lists most items in English and German. Only the President sits
          on the ECB Governing Council, and the frozen scorer reads English. This re-reads every stored Bundesbank item and
          marks it keep (English, by the President) or remove (German copy, another board member, or unreadable), then
          checks for BIS copies of his speeches that the Bundesbank feed already has. Unchecked: report only. Checked:
          deletes the rows marked remove. Run the backfill afterwards to rescore the kept ones.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={bbApply} disabled={bbBusy} onCheckedChange={v => setBbApply(v === true)} />
            Apply (delete rows marked remove)
          </label>
          <Button size="sm" disabled={bbBusy} onClick={() => (bbApply ? setBbConfirm(true) : runBundesbank())}>
            {bbBusy ? 'Checking…' : 'Run'}
          </Button>
        </div>
        {bbRows && bbRows.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-mono">
              checked {bbRows.length} · keep {bbRows.filter(r => r.keep).length} · remove {bbRows.filter(r => !r.keep).length}
              {bbBusy ? ' · running' : ''}
            </p>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground"><tr className="text-left">
                  <th className="py-1 pr-3">Date</th><th className="pr-3">Where</th><th className="pr-3">Title</th>
                  <th className="pr-3">Result</th><th>Reason</th>
                </tr></thead>
                <tbody>{bbRows.map(r => (
                  <tr key={r.part + r.id} className="border-t border-border align-top">
                    <td className="py-1 pr-3 font-mono whitespace-nowrap">{r.date}</td>
                    <td className="pr-3 whitespace-nowrap">{r.part}</td>
                    <td className="pr-3">{r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-primary underline">{r.title}</a> : r.title}</td>
                    <td className={`pr-3 whitespace-nowrap ${r.keep ? 'text-primary' : 'text-destructive'}`}>{r.keep ? 'keep' : 'remove'}</td>
                    <td className="text-muted-foreground">{r.reason}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-muted-foreground">Full result (copy and paste this back):</p>
            <textarea readOnly className="w-full h-32 text-[11px] font-mono rounded border border-border bg-background p-2"
              value={JSON.stringify(bbRows.map(({ id, url, ...r }) => r), null, 1)} onFocus={e => e.currentTarget.select()} />
          </div>
        )}
        {bbErr && <p className="text-xs text-destructive">{bbErr}</p>}
      </section>

      {/* Speaker calibration of the stored history */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Speaker calibration: apply to the history</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          New items are calibrated against each speaker&rsquo;s usual tone when scored; items rescored by the frozen backfill
          hold raw scores. This recalibrates every stored communication from its uncalibrated score, against baselines built
          from uncalibrated scores, as new items now are. Unchecked: report only. Checked: writes the new scores.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={rcApply} disabled={rcBusy} onCheckedChange={v => setRcApply(v === true)} />
            Apply (write the recalibrated scores)
          </label>
          <Button size="sm" disabled={rcBusy} onClick={() => (rcApply ? setRcConfirm(true) : runRecalibrate())}>
            {rcBusy ? 'Running…' : 'Run'}
          </Button>
        </div>
        {rcLog.length > 0 && (
          <div className="space-y-1 text-xs font-mono">
            {rcLog.map((r, i) => (
              <p key={i}>{String(r.bank)}: {String(r.communications)} communications · {String(r.speakers_with_baseline)} speakers with a baseline ·
                {' '}{String(r.to_change)} to change (mean |Δ| {String(r.mean_abs_change)}){r.apply ? ` · written ${String(r.written)}` : ''}</p>
            ))}
            <textarea readOnly className="w-full h-28 text-[11px] font-mono rounded border border-border bg-background p-2"
              value={JSON.stringify(rcLog, null, 1)} onFocus={e => e.currentTarget.select()} />
          </div>
        )}
        {rcErr && <p className="text-xs text-destructive">{rcErr}</p>}
      </section>

      {/* FOMC dissent history from the statements */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">FOMC dissent history: rebuild from the statements</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          Reads every FOMC statement since 2015 on federalreserve.gov and lists who voted against and what they preferred
          (hawkish or dovish relative to the decision). Unchecked: compares with the stored table and changes nothing.
          Checked: replaces the Fed rows of dissent_history with the statements&rsquo; record; the old rows come back in the result as a backup.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={dsApply} disabled={dsBusy} onCheckedChange={v => setDsApply(v === true)} />
            Apply (replace the Fed rows)
          </label>
          <Button size="sm" disabled={dsBusy} onClick={() => (dsApply ? setDsConfirm(true) : runDissents())}>
            {dsBusy ? 'Reading statements…' : 'Run'}
          </Button>
        </div>
        {dsResult && (
          <div className="space-y-2 text-xs">
            <p className="font-mono">
              statements {String(dsResult.statements ?? '—')} · dissents {String(dsResult.dissents ?? '—')}
              {dsResult.apply ? ` · inserted ${String(dsResult.inserted ?? 0)}` : ' · dry run'}
            </p>
            {Array.isArray(dsResult.not_in_statements) && <p><span className="text-destructive">In the table, not in the statements:</span> {(dsResult.not_in_statements as string[]).join('; ') || 'none'}</p>}
            {Array.isArray(dsResult.missing_from_table) && <p><span className="text-primary">In the statements, missing from the table:</span> {(dsResult.missing_from_table as string[]).join('; ') || 'none'}</p>}
            <p className="text-[11px] text-muted-foreground">Full result (copy and paste this back):</p>
            <textarea readOnly className="w-full h-32 text-[11px] font-mono rounded border border-border bg-background p-2"
              value={JSON.stringify(dsResult, null, 1)} onFocus={e => e.currentTarget.select()} />
          </div>
        )}
        {dsErr && <p className="text-xs text-destructive">{dsErr}</p>}
      </section>

      {/* Data releases: level scores */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Data releases: restore level scores</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          The index now reads each data release&rsquo;s level; the change since the previous release is a separate signal on Edge Signals.
          A few older releases were stored with a blended score (0.35&middot;level + 0.65&middot;change) and a raised weight. This puts back
          their level score and the series&rsquo; own weight. Unchecked: lists them. Checked: writes them.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={slApply} disabled={slBusy} onCheckedChange={v => setSlApply(v === true)} />
            Apply (write the level scores)
          </label>
          <Button size="sm" disabled={slBusy} onClick={() => (slApply ? setSlConfirm(true) : runStatLevels())}>
            {slBusy ? 'Running…' : 'Run'}
          </Button>
        </div>
        {slResult && (
          <div className="space-y-1 text-xs font-mono">
            <p>{String(slResult.blended ?? 0)} blended releases{slResult.apply ? ` · written ${String(slResult.written ?? 0)}` : ' · dry run'}</p>
            {Array.isArray(slResult.rows) && (slResult.rows as Record<string, unknown>[]).map((r, i) => (
              <p key={i}>{String(r.bank ?? '')} {String(r.date)} {String(r.title).slice(0, 60)}: {r.status ? String(r.status) : `${String(r.from)} → ${String(r.to)} (weight ${String(r.weight_from)} → ${String(r.weight_to)})`}</p>
            ))}
          </div>
        )}
        {slErr && <p className="text-xs text-destructive">{slErr}</p>}
      </section>

      {/* Data-release history */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Data history: releases back to 2017</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          The index&rsquo;s data part, and so &ldquo;our model&rdquo; on Predictions, needs data releases as far back as the
          communications. US: FRED first releases with their real publication dates for 2017&ndash;2024 (needs FRED_API_KEY). Euro area:
          Eurostat&rsquo;s database for 2017&ndash;2025, scored with the live thresholds (revised figures, release dates
          approximate). &ldquo;Euro-area GDP: fill 2026 gaps&rdquo; adds the 2026 GDP releases the live feed lost (until Dec 2026 it kept one
          Eurostat release per day), only where no GDP print is stored within 45 days: run it after a scrape. Unchecked: counts only. Checked: writes.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={dhApply} disabled={dhBusy} onCheckedChange={v => setDhApply(v === true)} />
            Apply (write the releases)
          </label>
          <Button size="sm" disabled={dhBusy} onClick={() => (dhApply ? setDhConfirm('fred') : runDataHistory('fred'))}>US data (FRED)</Button>
          <Button size="sm" disabled={dhBusy} onClick={() => (dhApply ? setDhConfirm('eurostat') : runDataHistory('eurostat'))}>Euro-area data (Eurostat)</Button>
          <Button size="sm" variant="outline" disabled={dhBusy} onClick={() => (dhApply ? setDhConfirm('eurostat-gdp') : runDataHistory('eurostat-gdp'))}>Euro-area GDP: fill 2026 gaps</Button>
          {dhBusy && <span className="text-xs text-muted-foreground">Running…</span>}
        </div>
        {dhLog.length > 0 && (
          <div className="space-y-1 text-xs font-mono">
            {dhLog.map((r, i) => (
              <p key={i}>
                {String(r.mode)} {String(r.from)}–{String(r.to)}: {String(r.found)} releases ({String(r.first ?? '—')} → {String(r.last ?? '—')})
                {r.apply ? ` · written ${String(r.saved)}` : ' · dry run'}
                {Number(r.skipped_near_stored) ? ` · ${String(r.skipped_near_stored)} left out (a print of that series is stored within 45 days)` : ''}
                {r.by_metric ? ` · ${Object.entries(r.by_metric as Record<string, number>).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}
                {Array.isArray(r.errors) && (r.errors as string[]).length > 0 ? ` · errors: ${(r.errors as string[]).join('; ')}` : ''}
              </p>
            ))}
          </div>
        )}
        {dhErr && <p className="text-xs text-destructive">{dhErr}</p>}
      </section>

      {/* FOMC minutes: release dates */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">FOMC minutes: date them at release</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          Minutes come out three weeks after a meeting, but the stored rows carry the meeting day, so they counted in the index
          weeks early and showed among a meeting&rsquo;s own releases. This moves each to the release date the Fed&rsquo;s calendar
          pages state (else three weeks on). Unchecked: lists them. Checked: writes them.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={mnApply} disabled={mnBusy} onCheckedChange={v => setMnApply(v === true)} />
            Apply (move the dates)
          </label>
          <Button size="sm" disabled={mnBusy} onClick={() => (mnApply ? setMnConfirm(true) : runRedateMinutes())}>{mnBusy ? 'Running…' : 'Run'}</Button>
        </div>
        {mnResult && (
          <div className="space-y-1 text-xs font-mono">
            <p>{String(mnResult.stored)} minutes stored · {String(mnResult.to_change)} to move ({String(mnResult.from_rule ?? 0)} by the three-week rule)
              {Number(mnResult.copies) ? ` · ${String(mnResult.copies)} copies of minutes stored on their release day (deleted on apply)` : ''}
              {mnResult.apply ? ` · moved ${String(mnResult.written)}${Number(mnResult.deleted) ? `, deleted ${String(mnResult.deleted)}` : ''}` : ' · dry run'}</p>
            {Array.isArray(mnResult.rows) && (mnResult.rows as Record<string, unknown>[]).map((r, i) => (
              <p key={i}>{String(r.title)}: {String(r.from)} → {String(r.to)}{r.stated ? '' : ' (rule)'}</p>
            ))}
          </div>
        )}
        {mnErr && <p className="text-xs text-destructive">{mnErr}</p>}
      </section>

      {/* Rows filed in the wrong place */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Misfiled rows: surveys among communications, non-voting speakers</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          Surveys and the ECB&rsquo;s &ldquo;New data release&rdquo; notices stored as communications are moved to the data channel, as new
          ones are filed (score 0, the old score kept with the row). Speeches by an acting governor without a Governing Council vote
          (Banco de España, Jun&ndash;Sep 2024) are removed. Unchecked: lists them. Checked: writes.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={mfApply} disabled={mfBusy} onCheckedChange={v => setMfApply(v === true)} />
            Apply (move and remove)
          </label>
          <Button size="sm" disabled={mfBusy} onClick={() => (mfApply ? setMfConfirm(true) : runMisfiled())}>{mfBusy ? 'Running…' : 'Run'}</Button>
        </div>
        {mfResult && (
          <div className="space-y-1 text-xs font-mono">
            <p>{(mfResult.to_statistical as unknown[] | undefined)?.length ?? 0} to the data channel · {(mfResult.not_rate_setters as unknown[] | undefined)?.length ?? 0} not rate-setters
              {mfResult.apply ? ` · moved ${String(mfResult.moved)}, removed ${String(mfResult.deleted)}` : ' · dry run'}</p>
            {[...((mfResult.to_statistical as Record<string, unknown>[]) ?? []), ...((mfResult.not_rate_setters as Record<string, unknown>[]) ?? [])].map((r, i) => (
              <p key={i}>{String(r.date)} {String(r.source)}: {String(r.title).slice(0, 90)} ({String(r.score)})</p>
            ))}
          </div>
        )}
        {mfErr && <p className="text-xs text-destructive">{mfErr}</p>}
      </section>

      {/* SEP history from the Fed's tables */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">SEP history: projections and dot plots since 2017</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          Each Summary of Economic Projections is scored from the Fed&rsquo;s own table, no AI: the change in the median
          projections and dots from the previous SEP, with the dots counted twice and the year after next added. Only SEPs since
          March 2025 are stored; this adds the ones from 2017 on, so the index history has them too. Unchecked: lists them with
          their scores. Checked: stores them.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={spApply} disabled={spBusy} onCheckedChange={v => setSpApply(v === true)} />
            Apply (store them)
          </label>
          <Button size="sm" disabled={spBusy} onClick={() => (spApply ? setSpConfirm(true) : runSepHistory())}>{spBusy ? 'Running…' : 'Run'}</Button>
        </div>
        {spResult && (
          <div className="space-y-1 text-xs font-mono">
            <p>{String(spResult.meetings)} SEP meetings · {String(spResult.to_add)} to add{spResult.apply ? ` · stored ${String(spResult.saved)}` : ' · dry run'}</p>
            {((spResult.notes as string[]) ?? []).map((n, i) => <p key={`n${i}`} className="text-muted-foreground">{n}</p>)}
            {((spResult.rows as Record<string, unknown>[]) ?? []).map((r, i) => (
              <p key={i}>{String(r.date)} {r.score != null ? `${Number(r.score) > 0 ? '+' : ''}${String(r.score)}` : ''} {String(r.status)}
                {Array.isArray(r.reasons) && r.reasons.length ? ` · ${(r.reasons as string[]).join(', ')}` : ''}</p>
            ))}
          </div>
        )}
        {spErr && <p className="text-xs text-destructive">{spErr}</p>}
      </section>

      {/* Layer 1 tags for rows stored before Layer 1 existed */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Relevance tags: communications stored before tagging</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          Communications stored before the relevance filter existed have no tag, so they count in the index whatever their
          subject. This gives each the tag a new item gets: from the title when the title decides it, otherwise from the text,
          read again from its address. Tagged macro-adjacent or operational, it leaves the index; operational ones are set to 0,
          as at import (the old score is kept with the row). Unchecked: lists the tags. Checked: writes them.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={rtApply} disabled={rtBusy} onCheckedChange={v => setRtApply(v === true)} />
            Apply (write the tags)
          </label>
          <Button size="sm" disabled={rtBusy} onClick={() => (rtApply ? setRtConfirm(true) : runRetag())}>{rtBusy ? 'Running…' : 'Run'}</Button>
        </div>
        {rtLog.length > 0 && (
          <div className="space-y-1 text-xs font-mono">
            {rtLog.map((r, i) => (
              <p key={i}>{String(r.bank)}: {String(r.read)} of {String(r.untagged_total)} untagged · {Object.entries((r.tagged ?? {}) as Record<string, number>).map(([k, v]) => `${k} ${v}`).join(', ') || 'none tagged'}
                {' '}· {String(r.leaves_index)} leave the index{Number(r.left_untagged) ? ` · ${String(r.left_untagged)} left untagged (no text)` : ''}{r.apply ? ` · written ${String(r.written)}` : ''}</p>
            ))}
            <textarea readOnly className="w-full h-40 text-[11px] font-mono rounded border border-border bg-background p-2"
              value={JSON.stringify(rtLog.flatMap(r => (r.rows as unknown[]) ?? []), null, 1)} onFocus={e => e.currentTarget.select()} />
          </div>
        )}
        {rtErr && <p className="text-xs text-destructive">{rtErr}</p>}
      </section>

      {/* History backfill (ECB, Fed) */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">History: backfill earlier years</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          The live feeds reach back to early 2025. This adds earlier communications from each bank&rsquo;s own records.
          ECB: Executive Board speeches and interviews (yearly index pages to 2024, then the ECB&rsquo;s dataset of all speeches),
          monetary policy decisions, press conferences and accounts. Fed: Board members&rsquo; speeches and, for every FOMC
          meeting, the statement, minutes and press-conference transcript. Source &ldquo;BIS archive&rdquo;: the other rate-setters&rsquo;
          speeches from the BIS central bankers&rsquo; speeches archive (texts included): ECB, euro-area governors once their country
          is in the euro area; Fed, Reserve Bank presidents in their voting years, which in that archive is in practice the New York
          Fed president. Source &ldquo;FRASER&rdquo; (Fed): the other Reserve Bank presidents&rsquo; speeches from the St. Louis Fed&rsquo;s
          archive, only while in office and in a year their bank votes (Bullard, Kashkari and Schmid are not in it). The Fed&rsquo;s own
          records now include Board members&rsquo; testimony to Congress. Items already stored are skipped; scoring is the frozen
          scorer, as for new items. Unchecked: counts each year and scores a sample without writing. Checked: writes the year page by page.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            Bank
            <select className="rounded border border-border bg-background px-2 py-1 text-sm" value={ehBank} disabled={ehBusy}
              onChange={e => { const b = e.target.value as 'ecb' | 'fed'; setEhBank(b); if (b === 'ecb' && ehSource === 'fraser') setEhSource('site'); setEhLog([]); }}>
              <option value="ecb">ECB</option>
              <option value="fed">Fed</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            Source
            <select className="rounded border border-border bg-background px-2 py-1 text-sm" value={ehSource} disabled={ehBusy}
              onChange={e => { setEhSource(e.target.value as 'site' | 'bis' | 'fraser'); setEhLog([]); }}>
              <option value="site">Bank&rsquo;s own records</option>
              <option value="bis">BIS archive (governors / NY Fed)</option>
              {ehBank === 'fed' && <option value="fraser">FRASER (Reserve Bank presidents)</option>}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            From
            <select className="rounded border border-border bg-background px-2 py-1 text-sm" value={ehFrom} disabled={ehBusy}
              onChange={e => { const v = +e.target.value; setEhFrom(v); if (v > ehTo) setEhTo(v); }}>
              {Array.from({ length: thisYear - 2016 }, (_, i) => 2017 + i).map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            to
            <select className="rounded border border-border bg-background px-2 py-1 text-sm" value={ehTo} disabled={ehBusy}
              onChange={e => { const v = +e.target.value; setEhTo(v); if (v < ehFrom) setEhFrom(v); }}>
              {Array.from({ length: thisYear - 2016 }, (_, i) => 2017 + i).map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={ehApply} disabled={ehBusy} onCheckedChange={v => setEhApply(v === true)} />
            Apply (write the new items)
          </label>
          <Button size="sm" disabled={ehBusy} onClick={() => (ehApply ? setEhConfirm(true) : runEcbHistory())}>
            {ehBusy ? 'Running…' : 'Run'}
          </Button>
        </div>
        {ehLog.length > 0 && (
          <div className="space-y-1 text-xs font-mono">
            {ehLog.map((r, i) => (
              <p key={i}>
                {String(r.bank ?? '')} {String(r.year)}{r.apply ? ` · page from ${String(r.offset)}` : ''}: {String(r.listed)} listed · {String(r.already_stored)} already stored ·
                {' '}{String(r.to_add)} to add{r.apply ? ` · written ${String(r.saved)}` : ''}
                {Array.isArray(r.notes) && (r.notes as string[]).length ? ` · ${(r.notes as string[]).join('; ')}` : ''}
              </p>
            ))}
            <textarea readOnly className="w-full h-32 text-[11px] font-mono rounded border border-border bg-background p-2"
              value={JSON.stringify(ehLog, null, 1)} onFocus={e => e.currentTarget.select()} />
          </div>
        )}
        {ehErr && <p className="text-xs text-destructive">{ehErr}</p>}
      </section>

      {/* Regional Fed presidents' speeches: preview */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Regional Fed presidents&rsquo; speeches (preview)</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          Read-only. Shows what the next scrapes would import from the regional Federal Reserve Banks&rsquo; own sites
          (New York, Boston, Richmond, Kansas City, Dallas, San Francisco): up to four new pages per bank, newest first. A page
          is imported only when it names the speaker as the bank&rsquo;s President and that bank had an FOMC vote in the
          year of the speech (New York always; the others by the fixed rotation). Each scrape then imports a few, with the
          full text and the page URL, and scores them like every other communication. Nothing is written here.
        </p>
        <Button size="sm" onClick={runFedReport} disabled={fedBusy}>{fedBusy ? 'Checking…' : 'Preview'}</Button>
        {fedRows && (
          <div className="space-y-2">
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground"><tr className="text-left">
                  <th className="py-1 pr-3">Bank</th><th className="pr-3">Result</th><th className="pr-3">Date</th>
                  <th className="pr-3">Speaker</th><th>Title / page</th>
                </tr></thead>
                <tbody>{fedRows.map((r, i) => (
                  <tr key={i} className="border-t border-border align-top">
                    <td className="py-1 pr-3 whitespace-nowrap">{r.bank.replace('Federal Reserve Bank of ', '')}</td>
                    <td className={`pr-3 ${/import/.test(r.result) ? 'text-primary' : 'text-muted-foreground'}`}>{r.result}</td>
                    <td className="pr-3 font-mono whitespace-nowrap">{r.date ?? ''}</td>
                    <td className="pr-3 whitespace-nowrap">{r.speaker ?? ''}</td>
                    <td><a href={r.url} target="_blank" rel="noopener noreferrer" className="text-primary underline break-all">{r.title ?? r.url}</a>
                      {r.words ? <span className="text-muted-foreground"> · {r.words} words</span> : null}
                      {r.note ? <p className="text-[11px] text-muted-foreground break-words">{r.note}</p> : null}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-muted-foreground">Full result (copy and paste this back):</p>
            <textarea readOnly className="w-full h-32 text-[11px] font-mono rounded border border-border bg-background p-2"
              value={JSON.stringify(fedRows, null, 1)} onFocus={e => e.currentTarget.select()} />
          </div>
        )}
        {fedErr && <p className="text-xs text-destructive">{fedErr}</p>}
      </section>

      {/* Member speech sources: read-only probe */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Probe member speech sources</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          Read-only. Checks which sources of real member speeches the function can read: the BIS archive (for past
          speeches) and the twelve regional Federal Reserve Banks&rsquo; speech pages, including any RSS feeds they
          advertise. Nothing is written. Takes up to a minute.
        </p>
        <Button size="sm" onClick={runProbe} disabled={probing}>{probing ? 'Probing…' : 'Run probe'}</Button>
        {probe && (
          <div className="space-y-2">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground"><tr className="text-left">
                  <th className="py-1 pr-3">Source</th><th className="pr-3">Status</th><th className="pr-3">Kind</th>
                  <th className="pr-3">Items / links</th><th className="pr-3">Dates</th><th>Feeds found</th>
                </tr></thead>
                <tbody>{probe.map((p, i) => {
                  const feeds = (p.feeds as { url: string; status: unknown; items?: number; min?: string; max?: string }[] | undefined) ?? [];
                  return (
                    <tr key={i} className="border-t border-border align-top">
                      <td className="py-1 pr-3"><a href={String(p.url)} target="_blank" rel="noopener noreferrer" className="text-primary underline">{String(p.name)}</a></td>
                      <td className="pr-3 font-mono">{String(p.status)}</td>
                      <td className="pr-3">{String(p.kind ?? '—')}</td>
                      <td className="pr-3 font-mono">{String(p.items ?? p.speech_links ?? '—')}</td>
                      <td className="pr-3 font-mono whitespace-nowrap">{p.min ? `${p.min} → ${p.max}` : '—'}</td>
                      <td className="font-mono">{feeds.length ? feeds.map(f => `${f.status} · ${f.items ?? 0} items${f.min ? ` · ${f.min}→${f.max}` : ''}`).join(' | ') : '—'}</td>
                    </tr>);
                })}</tbody>
              </table>
            </div>
            <p className="text-[11px] text-muted-foreground">Full result (copy and paste this back):</p>
            <textarea readOnly className="w-full h-40 text-[11px] font-mono rounded border border-border bg-background p-2"
              value={JSON.stringify(probe, null, 1)} onFocus={e => e.currentTarget.select()} />
          </div>
        )}
        {probeErr && <p className="text-xs text-destructive">{probeErr}</p>}
      </section>

      {/* AI-found member remarks: verify against real sources */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Verify AI-found member remarks</h2>
        <p className="text-xs text-muted-foreground leading-snug">
          The AI search recalls remarks from memory, so each one is checked against published news (GDELT, about the last
          three months). A remark counts as verified only if an article names the speaker, matches the headline and quotes
          the speaker on policy. Unchecked: report only, nothing is written. Checked: stores the article URL and the
          speaker&rsquo;s own sentences for verified remarks (run the backfill afterwards to score them) and marks the rest
          as not verified. Published scores do not change. About 5&ndash;20 seconds per remark.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex gap-1.5">
            {(['both', 'fed', 'ecb'] as const).map(b => (
              <Button key={b} size="sm" variant={rmBank === b ? 'default' : 'outline'} className="h-7 text-xs" disabled={rmRunning} onClick={() => setRmBank(b)}>
                {b.toUpperCase()}
              </Button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={rmApply} disabled={rmRunning} onCheckedChange={v => setRmApply(v === true)} />
            Apply (store verified sources)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={rmRecheck} disabled={rmRunning} onCheckedChange={v => setRmRecheck(v === true)} />
            Recheck remarks already marked not verified
          </label>
          {!rmRunning
            ? <Button size="sm" onClick={() => (rmApply ? setRmConfirm(true) : runResolve())}>Run</Button>
            : <Button size="sm" variant="destructive" onClick={() => { rmStop.current = true; }}>Stop after current batch</Button>}
        </div>
        {rmRows.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-mono">
              checked {rmRows.length} · verified {rmCounts.verified} · not verified {rmCounts.notVerified}{rmRunning ? ' · running' : ''}
            </p>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground"><tr className="text-left">
                  <th className="py-1 pr-3">Date</th><th className="pr-3">Bank</th><th className="pr-3">Title</th>
                  <th className="pr-3">Result</th><th>Source / reason</th>
                </tr></thead>
                <tbody>{rmRows.map(r => (
                  <tr key={r.id} className="border-t border-border align-top">
                    <td className="py-1 pr-3 font-mono whitespace-nowrap">{r.date}</td><td className="pr-3">{r.bank}</td>
                    <td className="pr-3">{r.title}</td>
                    <td className={`pr-3 whitespace-nowrap ${r.verified ? 'text-primary' : 'text-muted-foreground'}`}>{r.status}</td>
                    <td>{r.verified && r.url
                      ? <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-primary underline break-all">{r.url}</a>
                      : <span className="text-muted-foreground">{r.reason}</span>}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {rmErr && <p className="text-xs text-destructive">{rmErr}</p>}
      </section>

      {/* 3c — comparison */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-4">
        <h2 className="text-sm font-semibold">Frozen scorer vs previous Gemini score</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted-foreground"><tr className="text-left">
              <th className="py-1 pr-3">Bank</th><th className="pr-3">Pairs</th><th className="pr-3">Correlation</th>
              <th className="pr-3">Mean |difference|</th><th>Disagreement rate</th>
            </tr></thead>
            <tbody>{stats.map(s => (
              <tr key={s.bank} className="border-t border-border font-mono">
                <td className="py-1 pr-3 font-sans font-medium">{s.bank}</td><td className="pr-3">{s.n}</td><td className="pr-3">{fmt(s.corr)}</td>
                <td className="pr-3">{fmt(s.mae)}</td><td>{s.disRate == null ? '—' : `${(s.disRate * 100).toFixed(1)}%`}</td>
              </tr>))}
            </tbody>
          </table>
          <p className="text-[11px] text-muted-foreground mt-1">Disagreement: opposite signs with both scores beyond ±0.2. SEP rows excluded.</p>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          {stats.map(s => (
            <div key={s.bank} className="h-64">
              <p className="text-xs font-medium mb-1">{s.bank}: frozen (x) vs Gemini (y)</p>
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 5, right: 10, bottom: 20, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis type="number" dataKey="frozen_score" domain={[-1, 1]} tick={{ fontSize: 10 }} />
                  <YAxis type="number" dataKey="ai_score" domain={[-1, 1]} tick={{ fontSize: 10 }} />
                  <ReferenceLine x={0} className="stroke-muted-foreground" />
                  <ReferenceLine y={0} className="stroke-muted-foreground" />
                  <RTooltip formatter={(v: number) => v.toFixed(3)} />
                  <Scatter data={s.pairs} fill="hsl(var(--primary))" fillOpacity={0.55} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto">
          <p className="text-xs font-medium mb-1">20 largest differences</p>
          <table className="w-full text-xs">
            <thead className="text-muted-foreground"><tr className="text-left">
              <th className="py-1 pr-3">Date</th><th className="pr-3">Bank</th><th className="pr-3">Source</th><th className="pr-3">Title</th>
              <th className="pr-3">Frozen</th><th className="pr-3">Gemini</th><th />
            </tr></thead>
            <tbody>{topDisagreements.map(r => (
              <tr key={r.id} className="border-t border-border align-top">
                <td className="py-1 pr-3 font-mono whitespace-nowrap">{r.item_date}</td><td className="pr-3">{r.bank}</td>
                <td className="pr-3 whitespace-nowrap">{r.source}</td><td className="pr-3">{r.title}</td>
                <td className="pr-3 font-mono">{fmt(r.frozen_score, 2)}</td><td className="pr-3 font-mono">{fmt(r.ai_score, 2)}</td>
                <td>{r.url && <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-primary"><ExternalLink className="w-3 h-3" /></a>}</td>
              </tr>))}
            </tbody>
          </table>
        </div>
      </section>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{apply ? 'Overwrite published scores?' : 'Run a comparison backfill?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {apply
                ? `This rescores every stored ${bank === 'both' ? 'FED and ECB' : bank.toUpperCase()} communication with the frozen scorer and replaces the published score, label and dimensions. The previous Gemini score is kept in the audit record.`
                : `This writes the frozen score next to the existing score for every stored ${bank === 'both' ? 'FED and ECB' : bank.toUpperCase()} communication. Published scores do not change.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runBackfill}>{apply ? 'Overwrite' : 'Run'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={rcConfirm} onOpenChange={setRcConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Write recalibrated scores to the history?</AlertDialogTitle>
            <AlertDialogDescription>
              Stored communication scores change (each keeps its uncalibrated score in raw_score, so this can be undone by
              running the frozen backfill with Apply). The Dashboard index moves accordingly.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runRecalibrate}>Write</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={dsConfirm} onOpenChange={setDsConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the Fed dissent history?</AlertDialogTitle>
            <AlertDialogDescription>
              The Fed rows of dissent_history are deleted and replaced with the dissents listed in the FOMC statements.
              The old rows are returned in the result: copy them before leaving the page if you want to keep them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runDissents}>Replace</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={dhConfirm !== null} onOpenChange={o => !o && setDhConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Write the {dhConfirm === 'fred' ? 'US (FRED)' : dhConfirm === 'eurostat-gdp' ? 'missing 2026 euro-area GDP' : 'euro-area (Eurostat)'} data history?</AlertDialogTitle>
            <AlertDialogDescription>
              Data releases from 2017 are added to the statistical channel (rows already stored are updated, not duplicated). The index&rsquo;s
              history and the fitted models change accordingly; today&rsquo;s index does not, as it reads the last 60 days only.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => dhConfirm && runDataHistory(dhConfirm)}>Write</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={mfConfirm} onOpenChange={setMfConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move misfiled surveys and remove non-voting speakers?</AlertDialogTitle>
            <AlertDialogDescription>
              The listed surveys and data notices move to the data channel at score 0 (their old score is kept with the row), so they
              stop counting in the communications index; the listed speeches by a non-voting acting governor are deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runMisfiled}>Write</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={spConfirm} onOpenChange={setSpConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Store the SEP history?</AlertDialogTitle>
            <AlertDialogDescription>
              The listed SEPs (2017 on, not stored yet) are added as FOMC communications with their table scores, so they count in
              the Fed index and its history. SEPs already stored are left alone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runSepHistory}>Write</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={rtConfirm} onOpenChange={setRtConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Write relevance tags to the untagged history?</AlertDialogTitle>
            <AlertDialogDescription>
              Each untagged communication gets its relevance tag. Those tagged macro-adjacent or operational stop counting in the
              index, and operational ones are set to 0 (their old score is kept with the row). The index history moves accordingly.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runRetag}>Write</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={mnConfirm} onOpenChange={setMnConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move FOMC minutes to their release dates?</AlertDialogTitle>
            <AlertDialogDescription>
              Each stored minutes row gets the day it was released. The index history, meeting pages and document signals read the
              new dates; the scores themselves do not change.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runRedateMinutes}>Move</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={slConfirm} onOpenChange={setSlConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore level scores for blended data releases?</AlertDialogTitle>
            <AlertDialogDescription>
              The listed releases get back their level score and their series&rsquo; weight; the old surprise text is kept in
              policy_dimensions.surprise_note. The Dashboard data channel moves accordingly.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runStatLevels}>Write</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={ehConfirm} onOpenChange={setEhConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Add {ehBank === 'ecb' ? 'ECB' : 'Fed'} history{ehSource === 'bis' ? ' from the BIS archive' : ehSource === 'fraser' ? ' from FRASER' : ''} for {ehFrom === ehTo ? ehFrom : `${ehFrom}–${ehTo}`}?</AlertDialogTitle>
            <AlertDialogDescription>
              New {ehBank === 'ecb' ? 'ECB' : 'Fed'} communications are written to sentiment_items (about {ehSource === 'bis' ? (ehBank === 'ecb' ? '110–150' : '10–20') : ehSource === 'fraser' ? '15–50' : '80–200'} a year), scored
              by the frozen scorer. Stored items are not changed. Each new row carries the reason tag {ehTag},
              so the batch can be found and removed later. Keep this page open until it finishes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runEcbHistory}>Write</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bbConfirm} onOpenChange={setBbConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the Bundesbank rows marked remove?</AlertDialogTitle>
            <AlertDialogDescription>
              German copies, other board members&rsquo; items, unreadable pages and BIS copies of the President&rsquo;s
              speeches are deleted from the index. Run the backup query first if you want to be able to restore them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runBundesbank}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={rmConfirm} onOpenChange={setRmConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Store verification results?</AlertDialogTitle>
            <AlertDialogDescription>
              {`For ${rmBank === 'both' ? 'FED and ECB' : rmBank.toUpperCase()} AI-found remarks, verified ones get their article URL and the speaker's own sentences stored; the rest are marked not verified. Published scores do not change until you run the backfill.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runResolve}>Store</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
