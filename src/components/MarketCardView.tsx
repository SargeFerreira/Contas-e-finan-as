import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Download,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import {
  BankAccountOwner,
  HouseholdConfig,
  MARKET_CARD_CATEGORIES,
  MarketCardItem,
  NewMarketCardItem,
} from '../types/finance';
import {
  exportRowsToCSV,
  formatBRL,
  formatDateBR,
  formatMonthLabel,
  getTodayISO,
  normalizeText,
  parseFlexibleAmount,
  shiftMonthKey,
} from '../utils/format';

interface MarketCardViewProps {
  monthKey: string;
  allItems: MarketCardItem[];
  config: HouseholdConfig;
  hasTab: boolean;
  loading: boolean;
  busy: boolean;
  onAdd: (items: NewMarketCardItem[]) => Promise<void>;
  onUpdate: (item: MarketCardItem) => void;
  onDelete: (item: MarketCardItem) => void;
  onSelectMonth: (nextMonthKey: string) => void;
  onInitializeTabs: () => void;
}

const OWNERS: BankAccountOwner[] = ['A', 'B'];

export function MarketCardView({
  monthKey,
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
}: MarketCardViewProps) {
  const nameA = config.personAName || 'Pessoa A';
  const nameB = config.personBName || 'Pessoa B';
  const nextMonthKey = useMemo(() => shiftMonthKey(monthKey, 1), [monthKey]);

  // Default new purchases to enter NEXT month's invoice
  const [person, setPerson] = useState<BankAccountOwner>('A');
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [amountMode, setAmountMode] = useState<'installment' | 'total'>('installment');
  const [installmentCount, setInstallmentCount] = useState(1);
  const [installmentLabel, setInstallmentLabel] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayISO());
  const [billingMonth, setBillingMonth] = useState(nextMonthKey);
  const [category, setCategory] = useState<string>('Supermercado');
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState<MarketCardItem | null>(null);

  // Default table scope: next month's invoice (so user immediately sees the accumulating next bill)
  const [invoiceFilter, setInvoiceFilter] = useState<'next' | 'current' | 'all'>('next');
  const [personFilter, setPersonFilter] = useState<'all' | BankAccountOwner>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!editing) {
      setBillingMonth(shiftMonthKey(monthKey, 1));
    }
  }, [monthKey, editing]);

  const invoiceStats = useMemo(() => {
    let nextTotal = 0;
    let nextA = 0;
    let nextB = 0;
    let nextCount = 0;
    let currentTotal = 0;
    let currentCount = 0;

    for (const item of allItems) {
      if (item.billingMonth === nextMonthKey) {
        nextTotal += item.amount;
        nextCount += 1;
        if (item.person === 'A') nextA += item.amount;
        else nextB += item.amount;
      } else if (item.billingMonth === monthKey) {
        currentTotal += item.amount;
        currentCount += 1;
      }
    }

    return { nextTotal, nextA, nextB, nextCount, currentTotal, currentCount };
  }, [allItems, monthKey, nextMonthKey]);

  const displayedMonthKey = invoiceFilter === 'current' ? monthKey : nextMonthKey;
  const displayedBreakdown = useMemo(() => {
    let totalA = 0;
    let totalB = 0;
    for (const item of allItems) {
      if (invoiceFilter !== 'all' && item.billingMonth !== displayedMonthKey) continue;
      if (item.person === 'A') totalA += item.amount;
      else totalB += item.amount;
    }
    return { totalA, totalB };
  }, [allItems, invoiceFilter, displayedMonthKey]);

  const futureInvoices = useMemo(() => {
    const map = new Map<
      string,
      { month: string; count: number; total: number; totalA: number; totalB: number }
    >();
    for (const item of allItems) {
      if (item.billingMonth <= monthKey) continue;
      const entry = map.get(item.billingMonth) || {
        month: item.billingMonth,
        count: 0,
        total: 0,
        totalA: 0,
        totalB: 0,
      };
      entry.count += 1;
      entry.total += item.amount;
      if (item.person === 'A') entry.totalA += item.amount;
      else entry.totalB += item.amount;
      map.set(item.billingMonth, entry);
    }
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [allItems, monthKey]);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return allItems
      .filter((item) => {
        if (invoiceFilter === 'next' && item.billingMonth !== nextMonthKey) return false;
        if (invoiceFilter === 'current' && item.billingMonth !== monthKey) return false;
        if (personFilter !== 'all' && item.person !== personFilter) return false;
        if (q && !normalizeText(`${item.description} ${item.category} ${item.notes}`).includes(q)) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.purchaseDate.localeCompare(a.purchaseDate) || b.rowIndex - a.rowIndex
      );
  }, [allItems, invoiceFilter, nextMonthKey, monthKey, personFilter, search]);

  const parsedPreviewAmount = Math.abs(parseFlexibleAmount(amountInput));
  const projectedBillingTotal = useMemo(() => {
    if (parsedPreviewAmount <= 0 || editing) return null;
    const count = Math.max(1, Math.min(12, installmentCount));
    const firstParcel =
      count > 1 && amountMode === 'total'
        ? parsedPreviewAmount / count
        : parsedPreviewAmount;
    const existingForMonth = allItems
      .filter((i) => i.billingMonth === billingMonth)
      .reduce((s, i) => s + i.amount, 0);
    return existingForMonth + firstParcel;
  }, [parsedPreviewAmount, editing, installmentCount, amountMode, allItems, billingMonth]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Math.abs(parseFlexibleAmount(amountInput));
    if (!description.trim() || amount <= 0) return;

    const targetMonth = /^\d{4}-\d{2}$/.test(billingMonth) ? billingMonth : nextMonthKey;

    if (editing) {
      onUpdate({
        ...editing,
        purchaseDate,
        billingMonth: targetMonth,
        person,
        description: description.trim(),
        installment: installmentLabel.trim(),
        amount,
        category: category.trim() || 'Supermercado',
        notes: notes.trim(),
      });
      setEditing(null);
      setDescription('');
      setAmountInput('');
      setInstallmentLabel('');
      setNotes('');
      return;
    }

    const count = Math.max(1, Math.min(12, installmentCount));
    const perInstallment =
      count > 1 && amountMode === 'total'
        ? Math.floor((amount / count) * 100) / 100
        : Number(amount.toFixed(2));
    const remainder =
      count > 1 && amountMode === 'total'
        ? Number((amount - perInstallment * count).toFixed(2))
        : 0;

    const batch: NewMarketCardItem[] = [];
    for (let i = 0; i < count; i++) {
      const value = i === 0 ? Number((perInstallment + remainder).toFixed(2)) : perInstallment;
      batch.push({
        purchaseDate,
        billingMonth: i === 0 ? targetMonth : shiftMonthKey(targetMonth, i),
        person,
        description: description.trim(),
        installment: count > 1 ? `${i + 1}/${count}` : '',
        amount: value,
        category: category.trim() || 'Supermercado',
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

  const startEdit = (item: MarketCardItem) => {
    setEditing(item);
    setPerson(item.person);
    setDescription(item.description);
    setAmountInput(item.amount.toFixed(2).replace('.', ','));
    setPurchaseDate(item.purchaseDate);
    setBillingMonth(item.billingMonth);
    setInstallmentLabel(item.installment);
    setCategory(item.category);
    setNotes(item.notes);
  };

  const handleExport = () => {
    exportRowsToCSV(
      ['Data da compra', 'Fatura', 'Pessoa', 'Descrição', 'Parcela', 'Categoria', 'Valor', 'Observações'],
      filtered.map((c) => [
        formatDateBR(c.purchaseDate),
        c.billingMonth,
        `${c.person === 'A' ? nameA : nameB} (${c.person})`,
        c.description,
        c.installment,
        c.category,
        c.amount.toFixed(2).replace('.', ','),
        c.notes,
      ]),
      `cartao-mercado-${invoiceFilter === 'all' ? 'completo' : displayedMonthKey}.csv`
    );
  };

  if (!hasTab) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="text-sm text-amber-950 max-w-xl">
          <p className="font-semibold">Aba &ldquo;Cartão Mercado&rdquo; ainda não foi criada.</p>
          <p className="text-xs text-amber-800 mt-1 leading-relaxed">
            Crie a aba <strong>Cartão Mercado</strong> na sua planilha para anotar cada compra de
            mercado de <strong>{nameA} (A)</strong> ou <strong>{nameB} (B)</strong> e já saber o
            valor exato da fatura do mês seguinte.
          </p>
        </div>
        <button
          type="button"
          onClick={onInitializeTabs}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
        >
          <ShoppingCart className="h-3.5 w-3.5" />
          Criar abas faltantes
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4-column summary strip */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-teal-700">
            <span className="truncate">Fatura · {formatMonthLabel(nextMonthKey)}</span>
            <ShoppingCart className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-teal-800">
            {formatBRL(invoiceStats.nextTotal)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-slate-500">
            {formatBRL(invoiceStats.nextTotal / 2)} cada · {invoiceStats.nextCount} compra(s)
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 truncate">
            Fatura · {formatMonthLabel(monthKey)}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(invoiceStats.currentTotal)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-slate-500">
            {formatBRL(invoiceStats.currentTotal / 2)} cada · {invoiceStats.currentCount} compra(s)
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 truncate">
            Comprado por {nameA} (A)
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(displayedBreakdown.totalA)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {invoiceFilter === 'all' ? 'Todas as faturas' : formatMonthLabel(displayedMonthKey)}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 truncate">
            Comprado por {nameB} (B)
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(displayedBreakdown.totalB)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {invoiceFilter === 'all' ? 'Todas as faturas' : formatMonthLabel(displayedMonthKey)}
          </p>
        </div>
      </section>

      {/* Fast market purchase form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {editing
              ? `Editando compra: ${editing.description}`
              : 'Adicionar compra no Cartão Mercado'}
          </h2>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Quem comprou">
              {OWNERS.map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setPerson(o)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    person === o
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {o === 'A' ? `${nameA} (A)` : `${nameB} (B)`}
                </button>
              ))}
            </div>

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
                Cancelar
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <label htmlFor="mkt-desc" className="mb-1 block text-xs text-slate-600">
              Mercado / Descrição
            </label>
            <input
              id="mkt-desc"
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Atacadão, Carrefour, Hortifruti..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <div className="mb-1 flex items-center justify-between gap-1">
              <label htmlFor="mkt-amount" className="text-xs text-slate-600 truncate">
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
              id="mkt-amount"
              type="text"
              inputMode="decimal"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0,00"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="mkt-cat" className="mb-1 block text-xs text-slate-600">
              Categoria
            </label>
            <select
              id="mkt-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              {MARKET_CARD_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="mkt-date" className="mb-1 block text-xs text-slate-600">
              Data da compra
            </label>
            <input
              id="mkt-date"
              type="date"
              required
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            {editing ? (
              <>
                <label htmlFor="mkt-inst-lbl" className="mb-1 block text-xs text-slate-600">
                  Parcela
                </label>
                <input
                  id="mkt-inst-lbl"
                  type="text"
                  value={installmentLabel}
                  onChange={(e) => setInstallmentLabel(e.target.value)}
                  placeholder="Ex: 1/2"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </>
            ) : (
              <>
                <label htmlFor="mkt-inst" className="mb-1 block text-xs text-slate-600">
                  Parcelas
                </label>
                <select
                  id="mkt-inst"
                  value={installmentCount}
                  onChange={(e) => setInstallmentCount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  <option value={1}>1x (à vista)</option>
                  {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="mkt-bill-month" className="text-xs text-slate-600 whitespace-nowrap">
                Entra na fatura de:
              </label>
              <input
                id="mkt-bill-month"
                type="month"
                value={billingMonth}
                onChange={(e) => setBillingMonth(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setBillingMonth(nextMonthKey)}
                className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                  billingMonth === nextMonthKey
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Próximo mês
              </button>
              <button
                type="button"
                onClick={() => setBillingMonth(monthKey)}
                className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                  billingMonth === monthKey
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Este mês
              </button>
            </div>
          </div>

          {projectedBillingTotal !== null && (
            <span className="text-xs font-mono font-medium tabular-nums text-teal-700">
              Fatura de {formatMonthLabel(billingMonth)} irá para {formatBRL(projectedBillingTotal)}
            </span>
          )}
        </div>
      </form>

      {/* Filters & Purchases Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setInvoiceFilter('next')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  invoiceFilter === 'next'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Fatura {formatMonthLabel(nextMonthKey)}
              </button>
              <button
                type="button"
                onClick={() => setInvoiceFilter('current')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  invoiceFilter === 'current'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Fatura {formatMonthLabel(monthKey)}
              </button>
              <button
                type="button"
                onClick={() => setInvoiceFilter('all')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  invoiceFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todas ({allItems.length})
              </button>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              {(['all', 'A', 'B'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPersonFilter(p)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    personFilter === p
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p === 'all' ? 'A e B' : p === 'A' ? `${nameA} (A)` : `${nameB} (B)`}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-1 sm:flex-initial items-center gap-2">
            <div className="relative flex-1 sm:w-52">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar mercado..."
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
          <div className="p-6 text-sm text-slate-500">Carregando compras do mercado...</div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-1">
            <p className="font-display text-sm font-semibold text-slate-900">
              Nenhuma compra encontrada
            </p>
            <p className="text-xs text-slate-500">
              Cada compra lançada acima entra automaticamente na fatura do mês seguinte (
              {formatMonthLabel(nextMonthKey)}).
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="px-4 py-2.5 font-medium">Data</th>
                  <th className="px-3 py-2.5 font-medium">Fatura</th>
                  <th className="px-3 py-2.5 font-medium">Quem</th>
                  <th className="px-3 py-2.5 font-medium">Descrição</th>
                  <th className="px-3 py-2.5 font-medium">Categoria</th>
                  <th className="px-3 py-2.5 font-medium text-right">Valor</th>
                  <th className="px-4 py-2.5 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.id + item.rowIndex} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateBR(item.purchaseDate)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs tabular-nums text-teal-800 whitespace-nowrap">
                      {item.billingMonth}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                        {OWNERS.map((o) => (
                          <button
                            key={o}
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (o !== item.person) onUpdate({ ...item, person: o });
                            }}
                            title={o === 'A' ? nameA : nameB}
                            className={`rounded px-2 py-0.5 transition-colors ${
                              item.person === o
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            {o}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 min-w-[170px]">
                      <span className="font-medium text-slate-900">{item.description}</span>
                      {item.installment && (
                        <span className="ml-2 font-mono text-xs tabular-nums text-slate-400">
                          {item.installment}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                      {item.category}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-sm font-medium tabular-nums text-slate-900 whitespace-nowrap">
                      {formatBRL(item.amount)}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Future Market Invoices Forecast */}
      {futureInvoices.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <CalendarClock className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Próximas faturas do Cartão Mercado
                </h3>
                <p className="text-xs text-slate-500">
                  Valor exato acumulado por mês de vencimento da fatura.
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="px-5 py-2.5 font-medium">Fatura</th>
                  <th className="px-3 py-2.5 font-medium text-right">Compras</th>
                  <th className="px-3 py-2.5 font-medium text-right">Total</th>
                  <th className="px-3 py-2.5 font-medium text-right">{nameA} (A)</th>
                  <th className="px-3 py-2.5 font-medium text-right">{nameB} (B)</th>
                  <th className="px-3 py-2.5 font-medium text-right">÷ 2 cada</th>
                  <th className="px-5 py-2.5 font-medium text-right">Abrir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {futureInvoices.map((row) => (
                  <tr key={row.month} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                      {formatMonthLabel(row.month)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                      {row.count}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-teal-800 whitespace-nowrap">
                      {formatBRL(row.total)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {formatBRL(row.totalA)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {formatBRL(row.totalB)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatBRL(row.total / 2)}
                    </td>
                    <td className="px-5 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectMonth(row.month);
                          setInvoiceFilter('current');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                      >
                        Ver fatura
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
