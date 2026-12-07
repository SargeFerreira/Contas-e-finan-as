import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CreditCard,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  WalletCards,
  X,
} from 'lucide-react';
import {
  BankAccountOwner,
  HouseholdConfig,
  NewPersonalCardItem,
  PERSONAL_CARD_CATEGORIES,
  PersonalCardItem,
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

interface PersonalCardsViewProps {
  spreadsheetId: string;
  monthKey: string;
  allItems: PersonalCardItem[];
  config: HouseholdConfig;
  hasTab: boolean;
  loading: boolean;
  busy: boolean;
  onAdd: (items: NewPersonalCardItem[]) => Promise<void>;
  onUpdate: (item: PersonalCardItem) => void;
  onDelete: (item: PersonalCardItem) => void;
  onSelectMonth: (nextMonthKey: string) => void;
  onInitializeTabs: () => void;
}

type StoredCardsMap = { A: string[]; B: string[] };

const OWNERS: BankAccountOwner[] = ['A', 'B'];

function readStoredCards(spreadsheetId: string): StoredCardsMap {
  try {
    const raw = window.localStorage.getItem(`fluxo:personalCards:${spreadsheetId}`);
    if (!raw) return { A: [], B: [] };
    const parsed = JSON.parse(raw) as Partial<StoredCardsMap>;
    return {
      A: Array.isArray(parsed.A) ? parsed.A.filter((x) => typeof x === 'string' && x.trim()) : [],
      B: Array.isArray(parsed.B) ? parsed.B.filter((x) => typeof x === 'string' && x.trim()) : [],
    };
  } catch {
    return { A: [], B: [] };
  }
}

export function PersonalCardsView({
  spreadsheetId,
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
}: PersonalCardsViewProps) {
  const nameA = config.personAName || 'Pessoa A';
  const nameB = config.personBName || 'Pessoa B';
  const nextMonthKey = useMemo(() => shiftMonthKey(monthKey, 1), [monthKey]);

  const [activePerson, setActivePerson] = useState<BankAccountOwner>('A');
  const [selectedCard, setSelectedCard] = useState<string>('all');
  const [customCards, setCustomCards] = useState<StoredCardsMap>(() =>
    readStoredCards(spreadsheetId)
  );
  const [addingCard, setAddingCard] = useState(false);
  const [newCardName, setNewCardName] = useState('');

  // Form state
  const [cardName, setCardName] = useState('');
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [amountMode, setAmountMode] = useState<'installment' | 'total'>('installment');
  const [installmentCount, setInstallmentCount] = useState(1);
  const [installmentLabel, setInstallmentLabel] = useState('');
  const [startMonth, setStartMonth] = useState(monthKey);
  const [date, setDate] = useState(
    getTodayISO().startsWith(monthKey) ? getTodayISO() : `${monthKey}-01`
  );
  const [category, setCategory] = useState<string>('Compras');
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState<PersonalCardItem | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setCustomCards(readStoredCards(spreadsheetId));
  }, [spreadsheetId]);

  const persistCustomCards = (next: StoredCardsMap) => {
    setCustomCards(next);
    try {
      window.localStorage.setItem(`fluxo:personalCards:${spreadsheetId}`, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!editing) {
      setStartMonth(monthKey);
      setDate(getTodayISO().startsWith(monthKey) ? getTodayISO() : `${monthKey}-01`);
    }
  }, [monthKey, editing]);

  const personItems = useMemo(
    () => allItems.filter((i) => i.person === activePerson),
    [allItems, activePerson]
  );

  const personCards = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of customCards[activePerson]) {
      const trimmed = c.trim();
      if (trimmed) map.set(normalizeText(trimmed), trimmed);
    }
    for (const item of personItems) {
      const trimmed = item.cardName.trim();
      if (trimmed && !map.has(normalizeText(trimmed))) {
        map.set(normalizeText(trimmed), trimmed);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [customCards, activePerson, personItems]);

  // Keep selectedCard & form cardName synced when switching person or adding cards
  useEffect(() => {
    if (selectedCard !== 'all' && !personCards.includes(selectedCard)) {
      setSelectedCard('all');
    }
  }, [activePerson, personCards, selectedCard]);

  useEffect(() => {
    if (!editing) {
      if (selectedCard !== 'all') {
        setCardName(selectedCard);
      } else if (personCards.length > 0 && !personCards.includes(cardName)) {
        setCardName(personCards[0]);
      } else if (personCards.length === 0) {
        setCardName('');
      }
    }
  }, [activePerson, selectedCard, personCards, cardName, editing]);

  const monthItems = useMemo(
    () => personItems.filter((i) => getMonthKeyFromDate(i.date) === monthKey),
    [personItems, monthKey]
  );

  const totalsByCard = useMemo(() => {
    const totals = new Map<string, { current: number; next: number; count: number }>();
    for (const name of personCards) {
      totals.set(name, { current: 0, next: 0, count: 0 });
    }
    for (const item of personItems) {
      const m = getMonthKeyFromDate(item.date);
      const entry = totals.get(item.cardName) || { current: 0, next: 0, count: 0 };
      if (m === monthKey) {
        entry.current += item.amount;
        entry.count += 1;
      } else if (m === nextMonthKey) {
        entry.next += item.amount;
      }
      totals.set(item.cardName, entry);
    }
    return totals;
  }, [personCards, personItems, monthKey, nextMonthKey]);

  const summary = useMemo(() => {
    const scope =
      selectedCard === 'all'
        ? personItems
        : personItems.filter((i) => i.cardName === selectedCard);
    let currentTotal = 0;
    let currentCount = 0;
    let nextTotal = 0;
    let futureTotal = 0;
    for (const item of scope) {
      const m = getMonthKeyFromDate(item.date);
      if (m === monthKey) {
        currentTotal += item.amount;
        currentCount += 1;
      } else if (m > monthKey) {
        futureTotal += item.amount;
        if (m === nextMonthKey) nextTotal += item.amount;
      }
    }
    return { currentTotal, currentCount, nextTotal, futureTotal };
  }, [personItems, selectedCard, monthKey, nextMonthKey]);

  const upcomingForecast = useMemo(() => {
    const scope =
      selectedCard === 'all'
        ? personItems
        : personItems.filter((i) => i.cardName === selectedCard);
    const map = new Map<string, { month: string; count: number; total: number }>();
    for (const item of scope) {
      const m = getMonthKeyFromDate(item.date);
      if (m <= monthKey) continue;
      const entry = map.get(m) || { month: m, count: 0, total: 0 };
      entry.count += 1;
      entry.total += item.amount;
      map.set(m, entry);
    }
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [personItems, selectedCard, monthKey]);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return monthItems
      .filter((item) => {
        if (selectedCard !== 'all' && item.cardName !== selectedCard) return false;
        if (
          q &&
          !normalizeText(`${item.description} ${item.cardName} ${item.category} ${item.notes}`).includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.rowIndex - a.rowIndex);
  }, [monthItems, selectedCard, search]);

  const handleRegisterCard = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newCardName.trim();
    if (!trimmed) return;
    const exists = personCards.some((c) => normalizeText(c) === normalizeText(trimmed));
    if (!exists) {
      persistCustomCards({
        ...customCards,
        [activePerson]: [...customCards[activePerson], trimmed],
      });
    }
    setSelectedCard(trimmed);
    setCardName(trimmed);
    setNewCardName('');
    setAddingCard(false);
  };

  const handleRemoveEmptyCard = (name: string) => {
    const hasRows = personItems.some((i) => normalizeText(i.cardName) === normalizeText(name));
    if (hasRows) return;
    persistCustomCards({
      ...customCards,
      [activePerson]: customCards[activePerson].filter(
        (c) => normalizeText(c) !== normalizeText(name)
      ),
    });
    if (selectedCard === name) setSelectedCard('all');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Math.abs(parseFlexibleAmount(amountInput));
    const resolvedCard = cardName.trim();
    if (!description.trim() || !resolvedCard || amount <= 0) return;

    if (!personCards.some((c) => normalizeText(c) === normalizeText(resolvedCard))) {
      persistCustomCards({
        ...customCards,
        [activePerson]: [...customCards[activePerson], resolvedCard],
      });
    }

    if (editing) {
      onUpdate({
        ...editing,
        date,
        person: activePerson,
        cardName: resolvedCard,
        description: description.trim(),
        installment: installmentLabel.trim(),
        amount,
        category: category.trim() || 'Outros',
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

    const perInstallment =
      count > 1 && amountMode === 'total'
        ? Math.floor((amount / count) * 100) / 100
        : Number(amount.toFixed(2));
    const remainder =
      count > 1 && amountMode === 'total'
        ? Number((amount - perInstallment * count).toFixed(2))
        : 0;

    const batch: NewPersonalCardItem[] = [];
    for (let i = 0; i < count; i++) {
      const value = i === 0 ? Number((perInstallment + remainder).toFixed(2)) : perInstallment;
      batch.push({
        date: i === 0 ? baseDate : addMonthsToISO(baseDate, i),
        person: activePerson,
        cardName: resolvedCard,
        description: description.trim(),
        installment: count > 1 ? `${i + 1}/${count}` : '',
        amount: value,
        category: category.trim() || 'Outros',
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

  const startEdit = (item: PersonalCardItem) => {
    setEditing(item);
    setActivePerson(item.person);
    setCardName(item.cardName);
    setDescription(item.description);
    setAmountInput(item.amount.toFixed(2).replace('.', ','));
    setDate(item.date);
    setInstallmentLabel(item.installment);
    setCategory(item.category);
    setNotes(item.notes);
  };

  const activeName = activePerson === 'A' ? nameA : nameB;

  const handleExport = () => {
    exportRowsToCSV(
      ['Data', 'Pessoa', 'Cartão', 'Descrição', 'Parcela', 'Categoria', 'Valor', 'Observações'],
      filtered.map((c) => [
        formatDateBR(c.date),
        `${activeName} (${activePerson})`,
        c.cardName,
        c.description,
        c.installment,
        c.category,
        c.amount.toFixed(2).replace('.', ','),
        c.notes,
      ]),
      `cartoes-pessoais-${activePerson.toLowerCase()}-${monthKey}.csv`
    );
  };

  if (!hasTab) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="text-sm text-amber-950 max-w-xl">
          <p className="font-semibold">Aba &ldquo;Cartões Pessoais&rdquo; ainda não foi criada.</p>
          <p className="text-xs text-amber-800 mt-1 leading-relaxed">
            Crie a aba <strong>Cartões Pessoais</strong> na sua planilha para que{' '}
            <strong>{nameA} (A)</strong> e <strong>{nameB} (B)</strong> cadastrem seus próprios
            cartões de crédito e parcelas sem misturar com o acerto da casa.
          </p>
        </div>
        <button
          type="button"
          onClick={onInitializeTabs}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
        >
          <WalletCards className="h-3.5 w-3.5" />
          Criar abas faltantes
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Person A / Person B switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-lg border border-slate-200 bg-white p-1"
          role="tablist"
          aria-label="Selecionar pessoa"
        >
          {OWNERS.map((o) => {
            const label = o === 'A' ? `${nameA} (A)` : `${nameB} (B)`;
            const active = activePerson === o;
            return (
              <button
                key={o}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActivePerson(o);
                  setSelectedCard('all');
                  setEditing(null);
                  setAddingCard(false);
                }}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                Cartões de {label}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-slate-500">
          Gastos pessoais não entram na divisão 50/50 do <strong>Acerto do mês</strong>.
        </p>
      </div>

      {/* 4-column summary strip */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 truncate">
            {selectedCard === 'all' ? `Faturas ${activeName} no mês` : `${selectedCard} no mês`}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(summary.currentTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{summary.currentCount} compra(s)</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">
            Previsto · {formatMonthLabel(nextMonthKey)}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-teal-800">
            {formatBRL(summary.nextTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Próxima fatura</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total futuro comprometido</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatBRL(summary.futureTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Após {formatMonthLabel(monthKey)}</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Cartões de {activeName}</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {personCards.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Cadastrado(s)</p>
        </div>
      </section>

      {/* Personal cards shelf */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Cartões de {activeName} ({activePerson})
            </h2>
            <p className="text-xs text-slate-500">
              Clique em um cartão para filtrar ou adicione um novo cartão de crédito.
            </p>
          </div>
          {!addingCard && (
            <button
              type="button"
              onClick={() => setAddingCard(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar cartão
            </button>
          )}
        </div>

        {addingCard && (
          <form
            onSubmit={handleRegisterCard}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-teal-200 bg-teal-50/50 p-3"
          >
            <input
              type="text"
              required
              autoFocus
              value={newCardName}
              onChange={(e) => setNewCardName(e.target.value)}
              placeholder="Nome do cartão (ex: Nubank, Itaú, Inter, C6...)"
              className="flex-1 min-w-[200px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
            >
              Salvar cartão
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingCard(false);
                setNewCardName('');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
            >
              Cancelar
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setSelectedCard('all')}
            className={`rounded-lg border p-3.5 text-left transition-colors ${
              selectedCard === 'all'
                ? 'border-teal-700 bg-teal-50/70'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <p className="text-xs font-semibold text-slate-900">Todos os cartões</p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
              {formatBRL(monthItems.reduce((s, i) => s + i.amount, 0))}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {personCards.length} cartão(ões) · {monthItems.length} item(ns)
            </p>
          </button>

          {personCards.map((name) => {
            const stats = totalsByCard.get(name) || { current: 0, next: 0, count: 0 };
            const active = selectedCard === name;
            const isEmpty = !personItems.some(
              (i) => normalizeText(i.cardName) === normalizeText(name)
            );
            return (
              <div
                key={name}
                className={`relative rounded-lg border p-3.5 transition-colors ${
                  active
                    ? 'border-teal-700 bg-teal-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedCard(name)}
                  className="w-full text-left"
                >
                  <div className="flex items-center gap-1.5 pr-5">
                    <CreditCard className="h-3.5 w-3.5 text-teal-700 shrink-0" />
                    <span className="truncate text-xs font-semibold text-slate-900">{name}</span>
                  </div>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
                    {formatBRL(stats.current)}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                    Próx.: {formatBRL(stats.next)}
                  </p>
                </button>
                {isEmpty && (
                  <button
                    type="button"
                    onClick={() => handleRemoveEmptyCard(name)}
                    title="Remover cartão vazio"
                    aria-label={`Remover cartão ${name}`}
                    className="absolute right-2 top-2 rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Fast purchase form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {editing
              ? `Editando compra: ${editing.description}`
              : `Adicionar compra — ${activeName} (${activePerson})`}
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
          <div className="lg:col-span-2">
            <label htmlFor="pc-card" className="mb-1 block text-xs text-slate-600">
              Cartão
            </label>
            {personCards.length > 0 ? (
              <select
                id="pc-card"
                required
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                {personCards.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="pc-card"
                type="text"
                required
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                placeholder="Ex: Nubank"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            )}
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="pc-desc" className="mb-1 block text-xs text-slate-600">
              Descrição da compra
            </label>
            <input
              id="pc-desc"
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Amazon, Farmácia, Uber..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <div className="mb-1 flex items-center justify-between gap-1">
              <label htmlFor="pc-amount" className="text-xs text-slate-600 truncate">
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
              id="pc-amount"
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
            {editing ? (
              <>
                <label htmlFor="pc-inst-lbl" className="mb-1 block text-xs text-slate-600">
                  Parcela
                </label>
                <input
                  id="pc-inst-lbl"
                  type="text"
                  value={installmentLabel}
                  onChange={(e) => setInstallmentLabel(e.target.value)}
                  placeholder="Ex: 2/6"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </>
            ) : (
              <>
                <label htmlFor="pc-inst" className="mb-1 block text-xs text-slate-600">
                  Parcelas
                </label>
                <select
                  id="pc-inst"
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

          <div className="lg:col-span-2">
            <label htmlFor="pc-cat" className="mb-1 block text-xs text-slate-600">
              Categoria
            </label>
            <select
              id="pc-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              {PERSONAL_CARD_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-1 flex items-end">
            <button
              type="submit"
              disabled={busy || !description.trim() || !cardName.trim() || !amountInput.trim()}
              className="inline-flex h-[38px] w-full items-center justify-center rounded-lg bg-teal-700 px-3 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
            >
              {editing ? 'OK' : <Plus className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {!editing && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="pc-start-month" className="text-xs text-slate-600 whitespace-nowrap">
                  1ª parcela em:
                </label>
                <input
                  id="pc-start-month"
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
            </div>

            {installmentCount > 1 && (() => {
              const raw = Math.abs(parseFlexibleAmount(amountInput));
              const endMonth = shiftMonthKey(startMonth || monthKey, installmentCount - 1);
              const parcelVal = amountMode === 'total' ? raw / installmentCount : raw;
              const totalVal = amountMode === 'total' ? raw : raw * installmentCount;
              return (
                <span className="text-xs text-teal-700 font-medium font-mono tabular-nums">
                  {raw > 0
                    ? `${installmentCount}x de ${formatBRL(parcelVal)} (total ${formatBRL(totalVal)}) · ${formatMonthLabel(startMonth)} até ${formatMonthLabel(endMonth)}`
                    : `${installmentCount} parcelas · ${formatMonthLabel(startMonth)} até ${formatMonthLabel(endMonth)}`}
                </span>
              );
            })()}
          </div>
        )}
      </form>

      {/* Purchases Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <p className="text-xs font-medium text-slate-700">
            Compras de <strong>{activeName} ({activePerson})</strong> ·{' '}
            {selectedCard === 'all' ? 'Todos os cartões' : selectedCard} ·{' '}
            {formatMonthLabel(monthKey)}
          </p>

          <div className="flex flex-1 sm:flex-initial items-center gap-2">
            <div className="relative flex-1 sm:w-56">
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
          <div className="p-6 text-sm text-slate-500">Carregando compras...</div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-1">
            <p className="font-display text-sm font-semibold text-slate-900">
              Nenhuma compra em {formatMonthLabel(monthKey)}
            </p>
            <p className="text-xs text-slate-500">
              Cadastre um cartão acima e lance as compras de {activeName} ({activePerson}).
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="px-4 py-2.5 font-medium">Data</th>
                  <th className="px-3 py-2.5 font-medium">Cartão</th>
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
                      {formatDateBR(item.date)}
                    </td>
                    <td className="px-3 py-2.5 text-xs font-medium text-teal-800 whitespace-nowrap">
                      {item.cardName}
                    </td>
                    <td className="px-3 py-2.5 min-w-[180px]">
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

      {/* Upcoming Forecast */}
      {upcomingForecast.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <CalendarClock className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Previsão das próximas faturas — {activeName} ({activePerson})
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedCard === 'all' ? 'Todos os cartões pessoais' : selectedCard} após{' '}
                  {formatMonthLabel(monthKey)}.
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-slate-500">Total futuro</p>
              <p className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                {formatBRL(summary.futureTotal)}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="px-5 py-2.5 font-medium">Mês</th>
                  <th className="px-3 py-2.5 font-medium text-right">Itens</th>
                  <th className="px-3 py-2.5 font-medium text-right">Fatura prevista</th>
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
        </section>
      )}
    </div>
  );
}
