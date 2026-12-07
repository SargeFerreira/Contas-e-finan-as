import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  BANK_CATEGORIES,
  BANK_PAYMENT_METHODS,
  BankAccountOwner,
  BankPaymentMethod,
  BankTransaction,
  BankTransactionType,
  HouseholdConfig,
  NewBankTransaction,
} from '../types/finance';
import {
  exportRowsToCSV,
  formatBRL,
  formatDateBR,
  formatMonthLabel,
  getMonthKeyFromDate,
  getTodayISO,
  normalizeText,
  parseFlexibleAmount,
} from '../utils/format';

interface BankBalanceViewProps {
  monthKey: string;
  config: HouseholdConfig;
  initialBalanceA: number;
  initialBalanceB: number;
  transactions: BankTransaction[];
  hasTab: boolean;
  loading: boolean;
  busy: boolean;
  onSaveInitialBalance: (person: BankAccountOwner, nextBalance: number) => void;
  onAdd: (items: NewBankTransaction[]) => Promise<void>;
  onUpdate: (item: BankTransaction) => void;
  onDelete: (item: BankTransaction) => void;
  onInitializeTabs: () => void;
}

const OWNERS: BankAccountOwner[] = ['A', 'B'];

export function BankBalanceView({
  monthKey,
  config,
  initialBalanceA,
  initialBalanceB,
  transactions,
  hasTab,
  loading,
  busy,
  onSaveInitialBalance,
  onAdd,
  onUpdate,
  onDelete,
  onInitializeTabs,
}: BankBalanceViewProps) {
  const nameA = config.personAName || 'Pessoa A';
  const nameB = config.personBName || 'Pessoa B';
  const defaultDate = getTodayISO().startsWith(monthKey) ? getTodayISO() : `${monthKey}-01`;

  const [balanceInputA, setBalanceInputA] = useState(initialBalanceA.toFixed(2).replace('.', ','));
  const [balanceInputB, setBalanceInputB] = useState(initialBalanceB.toFixed(2).replace('.', ','));
  const [editingBalanceOf, setEditingBalanceOf] = useState<BankAccountOwner | null>(null);

  const [person, setPerson] = useState<BankAccountOwner>('A');
  const [type, setType] = useState<BankTransactionType>('Saída');
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<BankPaymentMethod>('Pix');
  const [category, setCategory] = useState<string>('Alimentação');
  const [date, setDate] = useState(defaultDate);
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState<BankTransaction | null>(null);

  const [personFilter, setPersonFilter] = useState<'all' | BankAccountOwner>('all');
  const [scopeFilter, setScopeFilter] = useState<'month' | 'all'>('month');
  const [typeFilter, setTypeFilter] = useState<'all' | BankTransactionType>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    setBalanceInputA(initialBalanceA.toFixed(2).replace('.', ','));
  }, [initialBalanceA]);

  useEffect(() => {
    setBalanceInputB(initialBalanceB.toFixed(2).replace('.', ','));
  }, [initialBalanceB]);

  useEffect(() => {
    if (!editing) {
      setDate(getTodayISO().startsWith(monthKey) ? getTodayISO() : `${monthKey}-01`);
    }
  }, [monthKey, editing]);

  const summary = useMemo(() => {
    let inA = 0;
    let outA = 0;
    let inB = 0;
    let outB = 0;
    let monthOut = 0;
    let monthIn = 0;
    let monthPixOut = 0;
    let monthOutCount = 0;
    let monthInCount = 0;

    for (const t of transactions) {
      if (t.person === 'A') {
        if (t.type === 'Entrada') inA += t.amount;
        else outA += t.amount;
      } else {
        if (t.type === 'Entrada') inB += t.amount;
        else outB += t.amount;
      }

      const matchesPerson = personFilter === 'all' || t.person === personFilter;
      if (matchesPerson && getMonthKeyFromDate(t.date) === monthKey) {
        if (t.type === 'Entrada') {
          monthIn += t.amount;
          monthInCount += 1;
        } else {
          monthOut += t.amount;
          monthOutCount += 1;
          if (t.method === 'Pix') monthPixOut += t.amount;
        }
      }
    }

    return {
      balanceA: initialBalanceA + inA - outA,
      balanceB: initialBalanceB + inB - outB,
      monthIn,
      monthOut,
      monthPixOut,
      monthOutCount,
      monthInCount,
    };
  }, [initialBalanceA, initialBalanceB, transactions, monthKey, personFilter]);

  const activePersonName = person === 'A' ? nameA : nameB;
  const activePersonBalance = person === 'A' ? summary.balanceA : summary.balanceB;
  const parsedPreviewAmount = Math.abs(parseFlexibleAmount(amountInput));
  const projectedBalance = useMemo(() => {
    if (parsedPreviewAmount <= 0 || editing) return null;
    return type === 'Saída'
      ? activePersonBalance - parsedPreviewAmount
      : activePersonBalance + parsedPreviewAmount;
  }, [parsedPreviewAmount, editing, type, activePersonBalance]);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return transactions
      .filter((t) => {
        if (personFilter !== 'all' && t.person !== personFilter) return false;
        if (scopeFilter === 'month' && getMonthKeyFromDate(t.date) !== monthKey) return false;
        if (typeFilter !== 'all' && t.type !== typeFilter) return false;
        if (q && !normalizeText(`${t.description} ${t.category} ${t.method} ${t.notes}`).includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.rowIndex - a.rowIndex);
  }, [transactions, personFilter, scopeFilter, monthKey, typeFilter, search]);

  const handleSaveBalance = (owner: BankAccountOwner) => {
    const raw = owner === 'A' ? balanceInputA : balanceInputB;
    const next = parseFlexibleAmount(raw);
    setEditingBalanceOf(null);
    onSaveInitialBalance(owner, next);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Math.abs(parseFlexibleAmount(amountInput));
    if (!description.trim() || amount <= 0) return;

    if (editing) {
      onUpdate({
        ...editing,
        date,
        description: description.trim(),
        person,
        type,
        amount,
        method,
        category: category.trim() || 'Outros',
        notes: notes.trim(),
      });
      setEditing(null);
      setDescription('');
      setAmountInput('');
      setNotes('');
      return;
    }

    await onAdd([
      {
        date,
        description: description.trim(),
        person,
        type,
        amount,
        method,
        category: category.trim() || 'Outros',
        notes: notes.trim(),
      },
    ]);
    setDescription('');
    setAmountInput('');
    setNotes('');
  };

  const startEdit = (item: BankTransaction) => {
    setEditing(item);
    setPerson(item.person);
    setType(item.type);
    setDescription(item.description);
    setAmountInput(item.amount.toFixed(2).replace('.', ','));
    setMethod(item.method);
    setCategory(item.category);
    setDate(item.date);
    setNotes(item.notes);
  };

  const handleExport = () => {
    exportRowsToCSV(
      ['Data', 'Pessoa', 'Descrição', 'Tipo', 'Forma', 'Categoria', 'Valor', 'Observações'],
      filtered.map((t) => [
        formatDateBR(t.date),
        `${t.person === 'A' ? nameA : nameB} (${t.person})`,
        t.description,
        t.type,
        t.method,
        t.category,
        (t.type === 'Saída' ? -t.amount : t.amount).toFixed(2).replace('.', ','),
        t.notes,
      ]),
      `conta-bancaria-${scopeFilter === 'month' ? monthKey : 'completo'}.csv`
    );
  };

  if (!hasTab) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="text-sm text-amber-950 max-w-xl">
          <p className="font-semibold">Aba &ldquo;Conta Bancária&rdquo; ainda não foi criada.</p>
          <p className="text-xs text-amber-800 mt-1 leading-relaxed">
            Crie a aba <strong>Conta Bancária</strong> na sua planilha para acompanhar o saldo
            separado de <strong>{nameA} (A)</strong> e <strong>{nameB} (B)</strong> e descontar
            automaticamente cada gasto no Pix ou débito — sem apagar nenhum lançamento existente.
          </p>
        </div>
        <button
          type="button"
          onClick={onInitializeTabs}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
        >
          <Wallet className="h-3.5 w-3.5" />
          Criar aba Conta Bancária
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4-Column Balance Summary (Separate A & B balances + Month inflows/outflows) */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {/* Person A Balance */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span className="truncate">Saldo {nameA} (A)</span>
            {editingBalanceOf !== 'A' && (
              <button
                type="button"
                onClick={() => setEditingBalanceOf('A')}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-800 shrink-0"
              >
                <Pencil className="h-3 w-3" />
                Inicial
              </button>
            )}
          </div>
          <p
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              summary.balanceA < 0 ? 'text-red-700' : 'text-teal-800'
            }`}
          >
            {formatBRL(summary.balanceA)}
          </p>
          {editingBalanceOf === 'A' ? (
            <div className="mt-2 flex items-center gap-1.5">
              <input
                type="text"
                inputMode="decimal"
                aria-label={`Saldo inicial de ${nameA}`}
                value={balanceInputA}
                onChange={(e) => setBalanceInputA(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveBalance('A');
                  if (e.key === 'Escape') {
                    setBalanceInputA(initialBalanceA.toFixed(2).replace('.', ','));
                    setEditingBalanceOf(null);
                  }
                }}
                autoFocus
                className="w-full min-w-0 rounded-md border border-teal-700 px-2 py-1 font-mono text-xs tabular-nums text-slate-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleSaveBalance('A')}
                disabled={busy}
                title="Salvar saldo inicial"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Save className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setBalanceInputA(initialBalanceA.toFixed(2).replace('.', ','));
                  setEditingBalanceOf(null);
                }}
                title="Cancelar"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <p className="mt-1 text-xs font-mono tabular-nums text-slate-500">
              Inicial: {formatBRL(initialBalanceA)}
            </p>
          )}
        </div>

        {/* Person B Balance */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span className="truncate">Saldo {nameB} (B)</span>
            {editingBalanceOf !== 'B' && (
              <button
                type="button"
                onClick={() => setEditingBalanceOf('B')}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-800 shrink-0"
              >
                <Pencil className="h-3 w-3" />
                Inicial
              </button>
            )}
          </div>
          <p
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              summary.balanceB < 0 ? 'text-red-700' : 'text-teal-800'
            }`}
          >
            {formatBRL(summary.balanceB)}
          </p>
          {editingBalanceOf === 'B' ? (
            <div className="mt-2 flex items-center gap-1.5">
              <input
                type="text"
                inputMode="decimal"
                aria-label={`Saldo inicial de ${nameB}`}
                value={balanceInputB}
                onChange={(e) => setBalanceInputB(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveBalance('B');
                  if (e.key === 'Escape') {
                    setBalanceInputB(initialBalanceB.toFixed(2).replace('.', ','));
                    setEditingBalanceOf(null);
                  }
                }}
                autoFocus
                className="w-full min-w-0 rounded-md border border-teal-700 px-2 py-1 font-mono text-xs tabular-nums text-slate-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleSaveBalance('B')}
                disabled={busy}
                title="Salvar saldo inicial"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Save className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setBalanceInputB(initialBalanceB.toFixed(2).replace('.', ','));
                  setEditingBalanceOf(null);
                }}
                title="Cancelar"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <p className="mt-1 text-xs font-mono tabular-nums text-slate-500">
              Inicial: {formatBRL(initialBalanceB)}
            </p>
          )}
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              Saídas no mês{personFilter !== 'all' ? ` (${personFilter})` : ''}
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 text-red-500" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(summary.monthOut)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-slate-500">
            Pix: {formatBRL(summary.monthPixOut)} · {summary.monthOutCount} item(ns)
          </p>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              Entradas no mês{personFilter !== 'all' ? ` (${personFilter})` : ''}
            </span>
            <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(summary.monthIn)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{summary.monthInCount} lançamento(s)</p>
        </div>
      </section>

      {/* Fast Pix / Bank Movement Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {editing
              ? `Editando movimentação: ${editing.description}`
              : 'Lançar gasto no Pix ou entrada na conta'}
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Pessoa">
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

            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setType('Saída')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  type === 'Saída'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Saída (−)
              </button>
              <button
                type="button"
                onClick={() => setType('Entrada')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  type === 'Entrada'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Entrada (+)
              </button>
            </div>

            {editing && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setDescription('');
                  setAmountInput('');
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
            <label htmlFor="bnk-desc" className="mb-1 block text-xs text-slate-600">
              Descrição
            </label>
            <input
              id="bnk-desc"
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                type === 'Saída' ? 'Ex: Padaria, Uber, Mercado...' : 'Ex: Salário, Pix recebido...'
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="bnk-amount" className="mb-1 block text-xs text-slate-600">
              Valor (R$)
            </label>
            <input
              id="bnk-amount"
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
            <label htmlFor="bnk-method" className="mb-1 block text-xs text-slate-600">
              Forma
            </label>
            <select
              id="bnk-method"
              value={method}
              onChange={(e) => setMethod(e.target.value as BankPaymentMethod)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              {BANK_PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="bnk-cat" className="mb-1 block text-xs text-slate-600">
              Categoria
            </label>
            <select
              id="bnk-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              {BANK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="bnk-date" className="mb-1 block text-xs text-slate-600">
              Data
            </label>
            <input
              id="bnk-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
            />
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

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {type === 'Saída'
              ? `Será descontado automaticamente do saldo de ${activePersonName} (${person}).`
              : `Será somado automaticamente ao saldo de ${activePersonName} (${person}).`}
          </span>
          {projectedBalance !== null && (
            <span
              className={`font-mono font-medium tabular-nums ${
                projectedBalance < 0 ? 'text-red-700' : 'text-teal-700'
              }`}
            >
              Saldo {activePersonName} ({person}) após lançar: {formatBRL(projectedBalance)}
            </span>
          )}
        </div>
      </form>

      {/* Filters & Statement Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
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

            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setScopeFilter('month')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  scopeFilter === 'month'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {formatMonthLabel(monthKey)}
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter('all')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  scopeFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todos
              </button>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              {(['all', 'Saída', 'Entrada'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTypeFilter(f)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    typeFilter === f
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f === 'all' ? 'Tudo' : f === 'Saída' ? 'Saídas' : 'Entradas'}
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
                placeholder="Buscar no extrato..."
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
          <div className="p-6 text-sm text-slate-500">Carregando movimentações...</div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-1">
            <p className="font-display text-sm font-semibold text-slate-900">
              Nenhuma movimentação encontrada
            </p>
            <p className="text-xs text-slate-500">
              Ajuste o saldo inicial de {nameA} (A) ou {nameB} (B) acima e lance seus Pix, débitos
              ou entradas para acompanhar cada saldo separado.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="px-4 py-2.5 font-medium">Data</th>
                  <th className="px-3 py-2.5 font-medium">Pessoa</th>
                  <th className="px-3 py-2.5 font-medium">Descrição</th>
                  <th className="px-3 py-2.5 font-medium">Forma</th>
                  <th className="px-3 py-2.5 font-medium">Categoria</th>
                  <th className="px-3 py-2.5 font-medium text-right">Valor</th>
                  <th className="px-4 py-2.5 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.id + item.rowIndex} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateBR(item.date)}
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
                    <td className="px-3 py-2.5 font-medium text-slate-900 min-w-[170px]">
                      {item.description}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                      {item.method}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                      {item.category}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono text-sm font-medium tabular-nums whitespace-nowrap ${
                        item.type === 'Entrada' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {item.type === 'Entrada' ? '+' : '−'} {formatBRL(item.amount)}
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
    </div>
  );
}
