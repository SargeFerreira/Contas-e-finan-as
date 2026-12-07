import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, CalendarClock, Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  CardOwner,
  HouseholdConfig,
  JointCardItem,
  NewJointCardItem,
} from '../types/finance';
import {
  addMonthsToISO,
  exportRowsToCSV,
  formatBRL,
  formatDateBR,
  formatMonthLabel,
  getMonthKeyFromDate,
  getTodayISO,
  normalizeText,
  parseFlexibleAmount,
  shiftMonthKey,
} from '../utils/format';

interface JointCardViewProps {
  monthKey: string;
  items: JointCardItem[];
  allItems: JointCardItem[];
  config: HouseholdConfig;
  hasTab: boolean;
  loading: boolean;
  busy: boolean;
  onAdd: (items: NewJointCardItem[]) => Promise<void>;
  onUpdate: (item: JointCardItem) => void;
  onDelete: (item: JointCardItem) => void;
  onSelectMonth: (nextMonthKey: string) => void;
  onInitializeTabs: () => void;
}

const OWNERS: CardOwner[] = ['A', 'B', 'A+B'];

export function JointCardView({
  monthKey,
  items,
  allItems,
  config,
  hasTab,
  loading,
  busy,
  onAdd,
  onUpdate,
  onDelete,
  onSelectMonth,
  onInitializeTabs,
}: JointCardViewProps) {
  const nameA = config.personAName || 'Pessoa A';
  const nameB = config.personBName || 'Pessoa B';
  const defaultDate = getTodayISO().startsWith(monthKey) ? getTodayISO() : `${monthKey}-01`;

  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [amountMode, setAmountMode] = useState<'installment' | 'total'>('installment');
  const [owner, setOwner] = useState<CardOwner>('A+B');
  const [date, setDate] = useState(defaultDate);
  const [startMonth, setStartMonth] = useState(monthKey);
  const [installmentCount, setInstallmentCount] = useState(1);
  const [installmentLabel, setInstallmentLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState<JointCardItem | null>(null);

  const [ownerFilter, setOwnerFilter] = useState<'all' | CardOwner>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!editing) {
      setStartMonth(monthKey);
      setDate(getTodayISO().startsWith(monthKey) ? getTodayISO() : `${monthKey}-01`);
    }
  }, [monthKey, editing]);

  const upcomingForecast = useMemo(() => {
    const map = new Map<
      string,
      { month: string; count: number; total: number; shareA: number; shareB: number }
    >();
    for (const c of allItems) {
      const m = getMonthKeyFromDate(c.date);
      if (m <= monthKey) continue;
      const entry = map.get(m) || { month: m, count: 0, total: 0, shareA: 0, shareB: 0 };
      entry.count += 1;
      entry.total += c.amount;
      if (c.owner === 'A') entry.shareA += c.amount;
      else if (c.owner === 'B') entry.shareB += c.amount;
      else {
        entry.shareA += c.amount / 2;
        entry.shareB += c.amount / 2;
      }
      map.set(m, entry);
    }
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [allItems, monthKey]);

  const totalFutureCommitted = useMemo(
    () => upcomingForecast.reduce((sum, row) => sum + row.total, 0),
    [upcomingForecast]
  );

  const nextMonthKey = useMemo(() => shiftMonthKey(monthKey, 1), [monthKey]);

  const totals = useMemo(() => {
    let onlyA = 0;
    let onlyB = 0;
    let shared = 0;
    for (const c of items) {
      if (c.owner === 'A') onlyA += c.amount;
      else if (c.owner === 'B') onlyB += c.amount;
      else shared += c.amount;
    }
    const total = onlyA + onlyB + shared;
    return {
      total,
      onlyA,
      onlyB,
      shared,
      shareA: onlyA + shared / 2,
      shareB: onlyB + shared / 2,
    };
  }, [items]);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return items
      .filter((c) => {
        if (ownerFilter !== 'all' && c.owner !== ownerFilter) return false;
        if (q && !normalizeText(`${c.description} ${c.notes}`).includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.rowIndex - a.rowIndex);
  }, [items, ownerFilter, search]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Math.abs(parseFlexibleAmount(amountInput));
    if (!description.trim() || amount <= 0) return;

    if (editing) {
      onUpdate({
        ...editing,
        date,
        description: description.trim(),
        owner,
        installment: installmentLabel.trim(),
        amount,
        notes: notes.trim(),
      });
      setEditing(null);
      setDescription('');
      setAmountInput('');
      setInstallmentLabel('');
      setNotes('');
      return;
    }

    const chosenMonth = /^\d{4}-\d{2}$/.test(startMonth) ? startMonth : monthKey;
    const baseDate = getTodayISO().startsWith(chosenMonth) ? getTodayISO() : `${chosenMonth}-01`;
    const count = Math.max(1, Math.min(24, installmentCount));
    const batch: NewJointCardItem[] = [];

    const perInstallment =
      count > 1 && amountMode === 'total'
        ? Math.floor((amount / count) * 100) / 100
        : Number(amount.toFixed(2));
    const remainder =
      count > 1 && amountMode === 'total'
        ? Number((amount - perInstallment * count).toFixed(2))
        : 0;

    for (let i = 0; i < count; i++) {
      const value = i === 0 ? Number((perInstallment + remainder).toFixed(2)) : perInstallment;
      batch.push({
        date: i === 0 ? baseDate : addMonthsToISO(baseDate, i),
        description: description.trim(),
        owner,
        installment: count > 1 ? `${i + 1}/${count}` : '',
        amount: value,
        notes: notes.trim(),
      });
    }

    await onAdd(batch);
    setDescription('');
    setAmountInput('');
    setInstallmentCount(1);
    setAmountMode('installment');
    setNotes('');
  };

  const startEdit = (item: JointCardItem) => {
    setEditing(item);
    setDescription(item.description);
    setAmountInput(item.amount.toFixed(2).replace('.', ','));
    setOwner(item.owner);
    setDate(item.date);
    setInstallmentLabel(item.installment);
    setNotes(item.notes);
  };

  const handleExport = () => {
    exportRowsToCSV(
      ['Data', 'Descrição', 'Responsável', 'Parcela', 'Valor', `Parte ${nameA}`, `Parte ${nameB}`, 'Observações'],
      filtered.map((c) => [
        formatDateBR(c.date),
        c.description,
        c.owner,
        c.installment,
        c.amount.toFixed(2).replace('.', ','),
        (c.owner === 'A' ? c.amount : c.owner === 'A+B' ? c.amount / 2 : 0).toFixed(2).replace('.', ','),
        (c.owner === 'B' ? c.amount : c.owner === 'A+B' ? c.amount / 2 : 0).toFixed(2).replace('.', ','),
        c.notes,
      ]),
      `cartao-conjunto-${monthKey}.csv`
    );
  };

  if (!hasTab) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="text-sm text-amber-950">
          <p className="font-semibold">Aba &ldquo;Cartão Conjunto&rdquo; não encontrada.</p>
          <p className="text-xs text-amber-800 mt-0.5">
            Crie a estrutura de 4 abas nesta planilha para detalhar a fatura com A, B e A+B.
          </p>
        </div>
        <button
          type="button"
          onClick={onInitializeTabs}
          disabled={busy}
          className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
        >
          Criar abas otimizadas
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4-column card breakdown */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Fatura total do mês</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(totals.total)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{items.length} compra(s)</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Só {nameA} (A)</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(totals.onlyA)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-teal-700">
            Total {nameA}: {formatBRL(totals.shareA)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Só {nameB} (B)</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(totals.onlyB)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-teal-700">
            Total {nameB}: {formatBRL(totals.shareB)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Juntos (A+B ÷ 2)</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(totals.shared)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-slate-500">
            {formatBRL(totals.shared / 2)} cada
          </p>
        </div>
      </section>

      {/* Fast invoice entry form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {editing ? `Editando compra: ${editing.description}` : 'Adicionar compra da fatura'}
          </h2>
          {editing && (
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setDescription('');
                setAmountInput('');
                setInstallmentLabel('');
                setNotes('');
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
            >
              <X className="h-3.5 w-3.5" />
              Cancelar edição
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <label htmlFor="cc-desc" className="mb-1 block text-xs text-slate-600">
              Descrição da compra
            </label>
            <input
              id="cc-desc"
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Farmácia, iFood, Loja, Pet shop..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <div className="mb-1 flex items-center justify-between gap-1">
              <label htmlFor="cc-amount" className="text-xs text-slate-600 truncate">
                {installmentCount > 1 && !editing
                  ? amountMode === 'total'
                    ? 'Valor total'
                    : 'Da parcela'
                  : 'Valor (R$)'}
              </label>
              {installmentCount > 1 && !editing && (
                <button
                  type="button"
                  onClick={() =>
                    setAmountMode((m) => (m === 'installment' ? 'total' : 'installment'))
                  }
                  className="text-[11px] font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
                >
                  {amountMode === 'total' ? 'Usar parcela' : 'Usar total'}
                </button>
              )}
            </div>
            <input
              id="cc-amount"
              type="text"
              inputMode="decimal"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0,00"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-3">
            <span className="mb-1 block text-xs text-slate-600">Responsável</span>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
              {OWNERS.map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOwner(o)}
                  className={`rounded-md py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    owner === o
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2">
            {editing ? (
              <>
                <label htmlFor="cc-inst-lbl" className="mb-1 block text-xs text-slate-600">
                  Parcela
                </label>
                <input
                  id="cc-inst-lbl"
                  type="text"
                  value={installmentLabel}
                  onChange={(e) => setInstallmentLabel(e.target.value)}
                  placeholder="Ex: 2/6"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </>
            ) : (
              <>
                <label htmlFor="cc-inst" className="mb-1 block text-xs text-slate-600">
                  Parcelas
                </label>
                <select
                  id="cc-inst"
                  value={installmentCount}
                  onChange={(e) => setInstallmentCount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  <option value={1}>1x</option>
                  {Array.from({ length: 23 }, (_, i) => i + 2).map((n) => (
                    <option key={n} value={n}>
                      {n}x
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>

          <div className="lg:col-span-1 flex items-end">
            <button
              type="submit"
              disabled={busy || !description.trim() || !amountInput.trim()}
              className="inline-flex h-[38px] w-full items-center justify-center rounded-lg bg-teal-700 px-3 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
            >
              {editing ? 'OK' : <Plus className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {!editing && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-2">
              <label htmlFor="cc-start-month" className="text-xs text-slate-600 whitespace-nowrap">
                1ª parcela em:
              </label>
              <input
                id="cc-start-month"
                type="month"
                value={startMonth}
                onChange={(e) => setStartMonth(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setStartMonth(monthKey)}
                className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                  startMonth === monthKey
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Este mês
              </button>
              <button
                type="button"
                onClick={() => setStartMonth(nextMonthKey)}
                className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                  startMonth === nextMonthKey
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Próximo mês
              </button>
            </div>
            {startMonth !== monthKey && (
              <span className="text-xs text-teal-700 font-medium">
                Entrará como previsão em {formatMonthLabel(startMonth)}
              </span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            <strong>A</strong> = 100% {nameA} · <strong>B</strong> = 100% {nameB} ·{' '}
            <strong>A+B</strong> = dividido por 2
          </span>
          {installmentCount > 1 && !editing && (() => {
            const raw = Math.abs(parseFlexibleAmount(amountInput));
            const endMonth = shiftMonthKey(startMonth || monthKey, installmentCount - 1);
            const parcelVal = amountMode === 'total' ? raw / installmentCount : raw;
            const totalVal = amountMode === 'total' ? raw : raw * installmentCount;
            return (
              <span className="text-teal-700 font-medium font-mono tabular-nums">
                {raw > 0
                  ? `${installmentCount}x de ${formatBRL(parcelVal)} (total ${formatBRL(totalVal)}) · ${formatMonthLabel(startMonth)} até ${formatMonthLabel(endMonth)}`
                  : `Serão lançadas ${installmentCount} parcelas (${formatMonthLabel(startMonth)} até ${formatMonthLabel(endMonth)}).`}
              </span>
            );
          })()}
        </div>
      </form>

      {/* Filters & Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            {(['all', 'A', 'B', 'A+B'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setOwnerFilter(f)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  ownerFilter === f
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f === 'all' ? 'Todos' : f}
              </button>
            ))}
          </div>

          <div className="flex flex-1 sm:flex-initial items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar compra..."
                className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleExport}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Carregando fatura...</div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-1">
            <p className="font-display text-sm font-semibold text-slate-900">
              Nenhuma compra em {formatMonthLabel(monthKey)}
            </p>
            <p className="text-xs text-slate-500">
              Adicione compras acima ou cole sua fatura na aba <strong>Importar planilha</strong>.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="px-4 py-2.5 font-medium">Data</th>
                  <th className="px-3 py-2.5 font-medium">Descrição</th>
                  <th className="px-3 py-2.5 font-medium">Marcação</th>
                  <th className="px-3 py-2.5 font-medium text-right">Valor</th>
                  <th className="px-3 py-2.5 font-medium text-right">{nameA} (A)</th>
                  <th className="px-3 py-2.5 font-medium text-right">{nameB} (B)</th>
                  <th className="px-4 py-2.5 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => {
                  const shareA =
                    item.owner === 'A' ? item.amount : item.owner === 'A+B' ? item.amount / 2 : 0;
                  const shareB =
                    item.owner === 'B' ? item.amount : item.owner === 'A+B' ? item.amount / 2 : 0;

                  return (
                    <tr key={item.id + item.rowIndex} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateBR(item.date)}
                      </td>
                      <td className="px-3 py-2 min-w-[180px]">
                        <span className="font-medium text-slate-900">{item.description}</span>
                        {item.installment && (
                          <span className="ml-2 font-mono text-xs tabular-nums text-slate-400">
                            {item.installment}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                          {OWNERS.map((o) => (
                            <button
                              key={o}
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                if (o !== item.owner) onUpdate({ ...item, owner: o });
                              }}
                              className={`rounded px-2 py-0.5 transition-colors ${
                                item.owner === o
                                  ? 'bg-slate-900 text-white'
                                  : 'text-slate-500 hover:text-slate-900'
                              }`}
                            >
                              {o}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-sm font-medium tabular-nums text-slate-900 whitespace-nowrap">
                        {formatBRL(item.amount)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono text-sm tabular-nums whitespace-nowrap ${
                          shareA > 0 ? 'text-slate-800' : 'text-slate-300'
                        }`}
                      >
                        {formatBRL(shareA)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono text-sm tabular-nums whitespace-nowrap ${
                          shareB > 0 ? 'text-slate-800' : 'text-slate-300'
                        }`}
                      >
                        {formatBRL(shareB)}
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            title="Editar"
                            aria-label={`Editar ${item.description}`}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(item)}
                            title="Excluir"
                            aria-label={`Excluir ${item.description}`}
                            className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Upcoming Months Forecast */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Previsão das próximas faturas
              </h3>
              <p className="text-xs text-slate-500">
                Parcelas e compras futuras já comprometidas após {formatMonthLabel(monthKey)}.
              </p>
            </div>
          </div>
          {upcomingForecast.length > 0 && (
            <div className="text-right">
              <p className="text-[11px] text-slate-500">Total futuro comprometido</p>
              <p className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                {formatBRL(totalFutureCommitted)}
              </p>
            </div>
          )}
        </div>

        {upcomingForecast.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            Nenhuma parcela prevista para os próximos meses. Ao lançar uma compra acima, escolha{' '}
            <strong>2x ou mais</strong> ou marque <strong>Próximo mês</strong> para montar sua
            previsão.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="px-5 py-2.5 font-medium">Mês</th>
                  <th className="px-3 py-2.5 font-medium text-right">Itens</th>
                  <th className="px-3 py-2.5 font-medium text-right">Fatura prevista</th>
                  <th className="px-3 py-2.5 font-medium text-right">{nameA} (A)</th>
                  <th className="px-3 py-2.5 font-medium text-right">{nameB} (B)</th>
                  <th className="px-5 py-2.5 font-medium text-right">Abrir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {upcomingForecast.map((row) => (
                  <tr key={row.month} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                      {formatMonthLabel(row.month)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                      {row.count}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatBRL(row.total)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {formatBRL(row.shareA)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {formatBRL(row.shareB)}
                    </td>
                    <td className="px-5 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectMonth(row.month)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                      >
                        Ver mês
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
