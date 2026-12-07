import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Calculator,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Layers,
  LogOut,
  Menu,
  PiggyBank,
  Receipt,
  RefreshCw,
  ShoppingCart,
  Upload,
  Wallet,
  WalletCards,
  X,
} from 'lucide-react';
import {
  AppView,
  BankAccountOwner,
  BankTransaction,
  ConfirmationRequest,
  ConnectedSpreadsheet,
  DEFAULT_HOUSEHOLD_CONFIG,
  FixedBill,
  HouseholdConfig,
  InvestmentItem,
  JointCardItem,
  MarketCardItem,
  NewBankTransaction,
  NewFixedBill,
  NewInvestmentItem,
  NewJointCardItem,
  NewMarketCardItem,
  NewPersonalCardItem,
  PersonalCardItem,
} from './types/finance';
import {
  clearCachedToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/auth';
import {
  addHouseholdTabsToExisting,
  appendBankTransactions,
  appendFixedBills,
  appendInvestments,
  appendJointCardItems,
  appendMarketCardItems,
  appendPersonalCardItems,
  createHouseholdSpreadsheet,
  deleteSheetRow,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  listDriveSpreadsheets,
  readBankAccount,
  readFixedBills,
  readHouseholdConfig,
  readInvestments,
  readJointCardItems,
  readMarketCardItems,
  readPersonalCardItems,
  repairSettlementTab,
  saveBankInitialBalance,
  saveHouseholdConfig,
  SheetsAuthError,
  updateBankTransaction,
  updateFixedBill,
  updateInvestment,
  updateJointCardItem,
  updateMarketCardItem,
  updatePersonalCardItem,
} from './services/sheets';
import {
  computeMonthlySettlement,
  formatBRL,
  formatMonthLabel,
  getCurrentMonthKey,
  getMonthKeyFromDate,
  shiftMonthKey,
} from './utils/format';
import { WelcomeScreen } from './components/WelcomeScreen';
import { SheetSetupScreen } from './components/SheetSetupScreen';
import { SettlementView } from './components/SettlementView';
import { BankBalanceView } from './components/BankBalanceView';
import { FixedBillsView } from './components/FixedBillsView';
import { InvestmentsView } from './components/InvestmentsView';
import { JointCardView } from './components/JointCardView';
import { PersonalCardsView } from './components/PersonalCardsView';
import { MarketCardView } from './components/MarketCardView';
import { ImportView } from './components/ImportView';
import { StructureView } from './components/StructureView';
import { ConfirmModal } from './components/ConfirmModal';

const LAST_SHEET_STORAGE_KEY = 'fluxo:lastSpreadsheetId';

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof Calculator }> = [
  { id: 'settlement', label: 'Acerto do mês', icon: Calculator },
  { id: 'bank', label: 'Saldo e Pix', icon: Wallet },
  { id: 'fixed', label: 'Contas fixas', icon: Receipt },
  { id: 'investments', label: 'Investimentos', icon: PiggyBank },
  { id: 'card', label: 'Cartão conjunto', icon: CreditCard },
  { id: 'personalCards', label: 'Cartões pessoais', icon: WalletCards },
  { id: 'marketCard', label: 'Cartão mercado', icon: ShoppingCart },
  { id: 'import', label: 'Importar planilha', icon: Upload },
  { id: 'structure', label: 'Estrutura', icon: Layers },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [returningEmail, setReturningEmail] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [spreadsheet, setSpreadsheet] = useState<ConnectedSpreadsheet | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [config, setConfig] = useState<HouseholdConfig>(DEFAULT_HOUSEHOLD_CONFIG);
  const [fixedBills, setFixedBills] = useState<FixedBill[]>([]);
  const [investments, setInvestments] = useState<InvestmentItem[]>([]);
  const [cardItems, setCardItems] = useState<JointCardItem[]>([]);
  const [personalCardItems, setPersonalCardItems] = useState<PersonalCardItem[]>([]);
  const [marketCardItems, setMarketCardItems] = useState<MarketCardItem[]>([]);
  const [bankInitialBalanceA, setBankInitialBalanceA] = useState(0);
  const [bankInitialBalanceB, setBankInitialBalanceB] = useState(0);
  const [bankTransactions, setBankTransactions] = useState<BankTransaction[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('settlement');
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [confirmRequest, setConfirmRequest] = useState<ConfirmationRequest | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const notify = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleAuthExpired = useCallback((message?: string) => {
    clearCachedToken();
    setToken(null);
    setAuthError(message || 'Sua sessão com o Google Sheets expirou. Entre novamente.');
  }, []);

  const loadAllData = useCallback(
    async (activeToken: string, meta: ConnectedSpreadsheet) => {
      setLoadingData(true);
      try {
        const [
          loadedCfg,
          loadedFixed,
          loadedInv,
          loadedCard,
          loadedBank,
          loadedPersonal,
          loadedMarket,
        ] = await Promise.all([
          readHouseholdConfig(activeToken, meta.spreadsheetId, meta.summaryTab),
          readFixedBills(activeToken, meta.spreadsheetId, meta.fixedTab),
          readInvestments(activeToken, meta.spreadsheetId, meta.investmentsTab),
          readJointCardItems(activeToken, meta.spreadsheetId, meta.cardTab),
          readBankAccount(activeToken, meta.spreadsheetId, meta.bankTab),
          readPersonalCardItems(activeToken, meta.spreadsheetId, meta.personalCardsTab),
          readMarketCardItems(activeToken, meta.spreadsheetId, meta.marketCardTab),
        ]);
        setConfig(loadedCfg);
        setFixedBills(loadedFixed);
        setInvestments(loadedInv);
        setCardItems(loadedCard);
        setPersonalCardItems(loadedPersonal);
        setMarketCardItems(loadedMarket);
        setBankInitialBalanceA(loadedBank.initialBalanceA);
        setBankInitialBalanceB(loadedBank.initialBalanceB);
        setBankTransactions(loadedBank.transactions);
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          handleAuthExpired(err.message);
          return;
        }
        notify('error', err instanceof Error ? err.message : 'Erro ao ler dados da planilha.');
      } finally {
        setLoadingData(false);
      }
    },
    [handleAuthExpired, notify]
  );

  const connectById = useCallback(
    async (activeToken: string, spreadsheetId: string, silent = false) => {
      setBusyAction(true);
      setSetupError(null);
      try {
        const meta = await fetchSpreadsheetMetadata(activeToken, spreadsheetId);
        setSpreadsheet(meta);
        setShowSetup(false);
        try {
          window.localStorage.setItem(LAST_SHEET_STORAGE_KEY, meta.spreadsheetId);
        } catch {
          // ignore
        }
        await loadAllData(activeToken, meta);
        if (!silent) {
          notify('success', `Planilha "${meta.title}" conectada.`);
        }
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          handleAuthExpired(err.message);
          return;
        }
        const msg = err instanceof Error ? err.message : 'Não foi possível abrir a planilha.';
        if (!silent) setSetupError(msg);
        else {
          try {
            window.localStorage.removeItem(LAST_SHEET_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
      } finally {
        setBusyAction(false);
      }
    },
    [handleAuthExpired, loadAllData, notify]
  );

  useEffect(() => {
    return initAuth(
      (signedUser, accessToken) => {
        setUser(signedUser);
        setToken(accessToken);
        setReturningEmail(null);
        setAuthReady(true);
      },
      (signedUser) => {
        setUser(null);
        setToken(null);
        setReturningEmail(signedUser?.email ?? null);
        setAuthReady(true);
      }
    );
  }, []);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setReturningEmail(null);

      let savedId: string | null = null;
      try {
        savedId = window.localStorage.getItem(LAST_SHEET_STORAGE_KEY);
      } catch {
        savedId = null;
      }
      if (savedId) {
        await connectById(result.accessToken, savedId, true);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('O login foi cancelado antes de concluir.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('O navegador bloqueou a janela de login. Permita pop-ups e tente novamente.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Erro ao entrar com o Google.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setSpreadsheet(null);
    setFixedBills([]);
    setInvestments([]);
    setCardItems([]);
    setPersonalCardItems([]);
    setMarketCardItems([]);
    setBankInitialBalanceA(0);
    setBankInitialBalanceB(0);
    setBankTransactions([]);
    setShowSetup(false);
    setReturningEmail(null);
  };

  const requireToken = (): string | null => {
    const active = token || getAccessToken();
    if (!active) {
      handleAuthExpired();
      return null;
    }
    return active;
  };

  const handleCreateSpreadsheet = async (
    title: string,
    referenceMonth: string,
    initialConfig: HouseholdConfig
  ) => {
    const activeToken = requireToken();
    if (!activeToken) return;
    setBusyAction(true);
    setSetupError(null);
    try {
      const created = await createHouseholdSpreadsheet(activeToken, {
        title,
        referenceMonth,
        config: initialConfig,
      });
      setSpreadsheet(created);
      setMonthKey(referenceMonth);
      setConfig(initialConfig);
      setShowSetup(false);
      setActiveView('settlement');
      try {
        window.localStorage.setItem(LAST_SHEET_STORAGE_KEY, created.spreadsheetId);
      } catch {
        // ignore
      }
      await loadAllData(activeToken, created);
      notify('success', `Planilha "${created.title}" criada com 7 abas no Google Sheets.`);
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        handleAuthExpired(err.message);
        return;
      }
      setSetupError(err instanceof Error ? err.message : 'Erro ao criar a planilha.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleConnectExisting = async (input: string) => {
    const activeToken = requireToken();
    if (!activeToken) return;
    const id = extractSpreadsheetId(input);
    if (!id) {
      setSetupError('Link ou ID inválido. Cole o endereço completo do Google Sheets.');
      return;
    }
    await connectById(activeToken, id, false);
  };

  const handleListDriveSheets = async () => {
    const activeToken = requireToken();
    if (!activeToken) return [];
    try {
      return await listDriveSpreadsheets(activeToken);
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        handleAuthExpired(err.message);
        return [];
      }
      throw err;
    }
  };

  const handleRefresh = async () => {
    const activeToken = requireToken();
    if (!activeToken || !spreadsheet) return;
    setBusyAction(true);
    try {
      const meta = await fetchSpreadsheetMetadata(activeToken, spreadsheet.spreadsheetId);
      setSpreadsheet(meta);
      await loadAllData(activeToken, meta);
      notify('success', 'Dados sincronizados com o Google Sheets.');
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        handleAuthExpired(err.message);
        return;
      }
      notify('error', err instanceof Error ? err.message : 'Erro ao sincronizar.');
    } finally {
      setBusyAction(false);
    }
  };

  // --- CONFIG ---
  const requestSaveConfig = (next: HouseholdConfig) => {
    if (!spreadsheet?.summaryTab) {
      setConfig(next);
      notify('success', 'Nomes e regra do cartão aplicados.');
      return;
    }
    setConfirmRequest({
      title: 'Salvar configuração na planilha?',
      description: `As células B2:B5 da aba "${spreadsheet.summaryTab}" serão atualizadas.`,
      details: [
        `Pessoa A: ${next.personAName}`,
        `Pessoa B: ${next.personBName}`,
        `Mês: ${monthKey}`,
        `Fatura do cartão paga por: ${next.cardBillPayer}`,
      ],
      confirmLabel: 'Salvar na planilha',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken || !spreadsheet.summaryTab) return;
        await saveHouseholdConfig(
          activeToken,
          spreadsheet.spreadsheetId,
          spreadsheet.summaryTab,
          next,
          monthKey
        );
        setConfig(next);
        notify('success', 'Configuração salva na aba Acerto.');
      },
    });
  };

  // --- FIXED BILLS ---
  const handleAddFixed = async (items: NewFixedBill[]) => {
    const activeToken = requireToken();
    if (!activeToken || !spreadsheet?.fixedTab) return;
    setBusyAction(true);
    try {
      await appendFixedBills(activeToken, spreadsheet.spreadsheetId, spreadsheet.fixedTab, items);
      await loadAllData(activeToken, spreadsheet);
      notify(
        'success',
        items.length === 1
          ? 'Conta fixa adicionada.'
          : `${items.length} contas fixas adicionadas.`
      );
    } catch (err) {
      if (err instanceof SheetsAuthError) handleAuthExpired(err.message);
      else notify('error', err instanceof Error ? err.message : 'Erro ao salvar conta fixa.');
    } finally {
      setBusyAction(false);
    }
  };

  const requestUpdateFixed = (item: FixedBill) => {
    if (!spreadsheet?.fixedTab) return;
    setConfirmRequest({
      title: 'Atualizar conta fixa?',
      description: `A linha ${item.rowIndex} da aba "${spreadsheet.fixedTab}" será alterada.`,
      details: [`${item.name} · ${formatBRL(item.amount)} · Pagou: ${item.paidBy} · ${item.status}`],
      confirmLabel: 'Confirmar alteração',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken || !spreadsheet.fixedTab) return;
        await updateFixedBill(activeToken, spreadsheet.spreadsheetId, spreadsheet.fixedTab, item);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Conta fixa atualizada.');
      },
    });
  };

  const requestDeleteFixed = (item: FixedBill) => {
    const tab = spreadsheet?.tabs.find((t) => t.title === spreadsheet.fixedTab);
    if (!spreadsheet || !tab) return;
    setConfirmRequest({
      title: 'Excluir conta fixa?',
      description: `A linha ${item.rowIndex} ("${item.name}") será removida permanentemente.`,
      details: [`${item.name} · ${formatBRL(item.amount)}`],
      confirmLabel: 'Excluir',
      destructive: true,
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        await deleteSheetRow(activeToken, spreadsheet.spreadsheetId, tab.sheetId, item.rowIndex);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Conta fixa excluída.');
      },
    });
  };

  // --- INVESTMENTS ---
  const handleAddInvestments = async (items: NewInvestmentItem[]) => {
    const activeToken = requireToken();
    if (!activeToken || !spreadsheet?.investmentsTab) return;
    setBusyAction(true);
    try {
      await appendInvestments(
        activeToken,
        spreadsheet.spreadsheetId,
        spreadsheet.investmentsTab,
        items
      );
      await loadAllData(activeToken, spreadsheet);
      notify(
        'success',
        items.length === 1
          ? 'Investimento adicionado.'
          : `${items.length} investimentos adicionados.`
      );
    } catch (err) {
      if (err instanceof SheetsAuthError) handleAuthExpired(err.message);
      else notify('error', err instanceof Error ? err.message : 'Erro ao salvar investimento.');
    } finally {
      setBusyAction(false);
    }
  };

  const requestUpdateInvestment = (item: InvestmentItem) => {
    if (!spreadsheet?.investmentsTab) return;
    setConfirmRequest({
      title: 'Atualizar investimento?',
      description: `A linha ${item.rowIndex} da aba "${spreadsheet.investmentsTab}" será alterada.`,
      details: [`${item.name} · ${formatBRL(item.amount)} · Aportou: ${item.paidBy} · ${item.status}`],
      confirmLabel: 'Confirmar alteração',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken || !spreadsheet.investmentsTab) return;
        await updateInvestment(
          activeToken,
          spreadsheet.spreadsheetId,
          spreadsheet.investmentsTab,
          item
        );
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Investimento atualizado.');
      },
    });
  };

  const requestDeleteInvestment = (item: InvestmentItem) => {
    const tab = spreadsheet?.tabs.find((t) => t.title === spreadsheet.investmentsTab);
    if (!spreadsheet || !tab) return;
    setConfirmRequest({
      title: 'Excluir investimento?',
      description: `A linha ${item.rowIndex} ("${item.name}") será removida permanentemente.`,
      details: [`${item.name} · ${formatBRL(item.amount)}`],
      confirmLabel: 'Excluir',
      destructive: true,
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        await deleteSheetRow(activeToken, spreadsheet.spreadsheetId, tab.sheetId, item.rowIndex);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Investimento excluído.');
      },
    });
  };

  // --- JOINT CARD ---
  const handleAddCard = async (items: NewJointCardItem[]) => {
    const activeToken = requireToken();
    if (!activeToken || !spreadsheet?.cardTab) return;
    setBusyAction(true);
    try {
      await appendJointCardItems(activeToken, spreadsheet.spreadsheetId, spreadsheet.cardTab, items);
      await loadAllData(activeToken, spreadsheet);
      notify(
        'success',
        items.length === 1
          ? 'Compra adicionada à fatura.'
          : `${items.length} parcelas adicionadas à fatura.`
      );
    } catch (err) {
      if (err instanceof SheetsAuthError) handleAuthExpired(err.message);
      else notify('error', err instanceof Error ? err.message : 'Erro ao salvar compra.');
    } finally {
      setBusyAction(false);
    }
  };

  const requestUpdateCard = (item: JointCardItem) => {
    if (!spreadsheet?.cardTab) return;
    setConfirmRequest({
      title: 'Atualizar compra do cartão?',
      description: `A linha ${item.rowIndex} da aba "${spreadsheet.cardTab}" será alterada.`,
      details: [`${item.description} · Marcação: ${item.owner} · ${formatBRL(item.amount)}`],
      confirmLabel: 'Confirmar alteração',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken || !spreadsheet.cardTab) return;
        await updateJointCardItem(activeToken, spreadsheet.spreadsheetId, spreadsheet.cardTab, item);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Compra do cartão atualizada.');
      },
    });
  };

  const requestDeleteCard = (item: JointCardItem) => {
    const tab = spreadsheet?.tabs.find((t) => t.title === spreadsheet.cardTab);
    if (!spreadsheet || !tab) return;
    setConfirmRequest({
      title: 'Excluir compra da fatura?',
      description: `A linha ${item.rowIndex} ("${item.description}") será removida permanentemente.`,
      details: [`${item.description} · ${item.owner} · ${formatBRL(item.amount)}`],
      confirmLabel: 'Excluir',
      destructive: true,
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        await deleteSheetRow(activeToken, spreadsheet.spreadsheetId, tab.sheetId, item.rowIndex);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Compra excluída da fatura.');
      },
    });
  };

  // --- PERSONAL CARDS (A / B) ---
  const handleAddPersonalCard = async (items: NewPersonalCardItem[]) => {
    const activeToken = requireToken();
    if (!activeToken || !spreadsheet?.personalCardsTab) return;
    setBusyAction(true);
    try {
      await appendPersonalCardItems(
        activeToken,
        spreadsheet.spreadsheetId,
        spreadsheet.personalCardsTab,
        items
      );
      await loadAllData(activeToken, spreadsheet);
      notify(
        'success',
        items.length === 1
          ? `Compra adicionada ao cartão "${items[0].cardName}".`
          : `${items.length} parcelas adicionadas ao cartão "${items[0]?.cardName || 'pessoal'}".`
      );
    } catch (err) {
      if (err instanceof SheetsAuthError) handleAuthExpired(err.message);
      else notify('error', err instanceof Error ? err.message : 'Erro ao salvar compra pessoal.');
    } finally {
      setBusyAction(false);
    }
  };

  const requestUpdatePersonalCard = (item: PersonalCardItem) => {
    if (!spreadsheet?.personalCardsTab) return;
    const tabName = spreadsheet.personalCardsTab;
    const who =
      item.person === 'A' ? config.personAName || 'Pessoa A' : config.personBName || 'Pessoa B';
    setConfirmRequest({
      title: 'Atualizar compra do cartão pessoal?',
      description: `A linha ${item.rowIndex} da aba "${tabName}" será alterada.`,
      details: [
        `${who} (${item.person}) · ${item.cardName} · ${item.description} · ${formatBRL(item.amount)}`,
      ],
      confirmLabel: 'Confirmar alteração',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        await updatePersonalCardItem(activeToken, spreadsheet.spreadsheetId, tabName, item);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Compra do cartão pessoal atualizada.');
      },
    });
  };

  const requestDeletePersonalCard = (item: PersonalCardItem) => {
    const tab = spreadsheet?.tabs.find((t) => t.title === spreadsheet.personalCardsTab);
    if (!spreadsheet || !tab) return;
    const who =
      item.person === 'A' ? config.personAName || 'Pessoa A' : config.personBName || 'Pessoa B';
    setConfirmRequest({
      title: 'Excluir compra do cartão pessoal?',
      description: `A linha ${item.rowIndex} ("${item.description}") será removida permanentemente.`,
      details: [
        `${who} (${item.person}) · ${item.cardName} · ${item.description} · ${formatBRL(item.amount)}`,
      ],
      confirmLabel: 'Excluir',
      destructive: true,
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        await deleteSheetRow(activeToken, spreadsheet.spreadsheetId, tab.sheetId, item.rowIndex);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Compra excluída do cartão pessoal.');
      },
    });
  };

  // --- MARKET CARD ---
  const handleAddMarketCard = async (items: NewMarketCardItem[]) => {
    const activeToken = requireToken();
    if (!activeToken || !spreadsheet?.marketCardTab) return;
    setBusyAction(true);
    try {
      await appendMarketCardItems(
        activeToken,
        spreadsheet.spreadsheetId,
        spreadsheet.marketCardTab,
        items
      );
      await loadAllData(activeToken, spreadsheet);
      const first = items[0];
      notify(
        'success',
        items.length === 1 && first
          ? `Compra de ${formatBRL(first.amount)} adicionada à fatura de ${formatMonthLabel(first.billingMonth)}.`
          : `${items.length} parcelas adicionadas ao Cartão Mercado.`
      );
    } catch (err) {
      if (err instanceof SheetsAuthError) handleAuthExpired(err.message);
      else notify('error', err instanceof Error ? err.message : 'Erro ao salvar compra do mercado.');
    } finally {
      setBusyAction(false);
    }
  };

  const requestUpdateMarketCard = (item: MarketCardItem) => {
    if (!spreadsheet?.marketCardTab) return;
    const tabName = spreadsheet.marketCardTab;
    const who =
      item.person === 'A' ? config.personAName || 'Pessoa A' : config.personBName || 'Pessoa B';
    setConfirmRequest({
      title: 'Atualizar compra do Cartão Mercado?',
      description: `A linha ${item.rowIndex} da aba "${tabName}" será alterada.`,
      details: [
        `${who} (${item.person}) · ${item.description} · Fatura ${formatMonthLabel(item.billingMonth)} · ${formatBRL(item.amount)}`,
      ],
      confirmLabel: 'Confirmar alteração',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        await updateMarketCardItem(activeToken, spreadsheet.spreadsheetId, tabName, item);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Compra do Cartão Mercado atualizada.');
      },
    });
  };

  const requestDeleteMarketCard = (item: MarketCardItem) => {
    const tab = spreadsheet?.tabs.find((t) => t.title === spreadsheet.marketCardTab);
    if (!spreadsheet || !tab) return;
    const who =
      item.person === 'A' ? config.personAName || 'Pessoa A' : config.personBName || 'Pessoa B';
    setConfirmRequest({
      title: 'Excluir compra do Cartão Mercado?',
      description: `A linha ${item.rowIndex} ("${item.description}") será removida permanentemente.`,
      details: [
        `${who} (${item.person}) · ${item.description} · Fatura ${formatMonthLabel(item.billingMonth)} · ${formatBRL(item.amount)}`,
      ],
      confirmLabel: 'Excluir',
      destructive: true,
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        await deleteSheetRow(activeToken, spreadsheet.spreadsheetId, tab.sheetId, item.rowIndex);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Compra excluída do Cartão Mercado.');
      },
    });
  };

  // --- BANK ACCOUNT & PIX (A / B) ---
  const requestSaveBankInitialBalance = (person: BankAccountOwner, nextBalance: number) => {
    if (!spreadsheet?.bankTab) return;
    const bankTab = spreadsheet.bankTab;
    const personName = person === 'A' ? config.personAName || 'Pessoa A' : config.personBName || 'Pessoa B';
    const currentInitial = person === 'A' ? bankInitialBalanceA : bankInitialBalanceB;
    const cell = person === 'A' ? 'B2' : 'B3';
    setConfirmRequest({
      title: `Atualizar saldo inicial de ${personName} (${person})?`,
      description: `A célula ${cell} da aba "${bankTab}" será atualizada para ${formatBRL(nextBalance)}.`,
      details: [
        `Conta: ${personName} (${person})`,
        `Saldo inicial anterior: ${formatBRL(currentInitial)}`,
        `Novo saldo inicial: ${formatBRL(nextBalance)}`,
      ],
      confirmLabel: 'Salvar saldo',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        await saveBankInitialBalance(
          activeToken,
          spreadsheet.spreadsheetId,
          bankTab,
          person,
          nextBalance
        );
        if (person === 'A') setBankInitialBalanceA(nextBalance);
        else setBankInitialBalanceB(nextBalance);
        notify('success', `Saldo inicial de ${personName} (${person}) atualizado.`);
      },
    });
  };

  const handleAddBank = async (items: NewBankTransaction[]) => {
    const activeToken = requireToken();
    if (!activeToken || !spreadsheet?.bankTab) return;
    setBusyAction(true);
    try {
      await appendBankTransactions(activeToken, spreadsheet.spreadsheetId, spreadsheet.bankTab, items);
      await loadAllData(activeToken, spreadsheet);
      const first = items[0];
      const who =
        first?.person === 'A'
          ? config.personAName || 'Pessoa A'
          : config.personBName || 'Pessoa B';
      notify(
        'success',
        items.length === 1 && first
          ? first.type === 'Saída'
            ? `${first.method} de ${formatBRL(first.amount)} descontado do saldo de ${who} (${first.person}).`
            : `Entrada de ${formatBRL(first.amount)} somada ao saldo de ${who} (${first.person}).`
          : `${items.length} movimentações lançadas.`
      );
    } catch (err) {
      if (err instanceof SheetsAuthError) handleAuthExpired(err.message);
      else notify('error', err instanceof Error ? err.message : 'Erro ao salvar movimentação.');
    } finally {
      setBusyAction(false);
    }
  };

  const requestUpdateBank = (item: BankTransaction) => {
    if (!spreadsheet?.bankTab) return;
    const bankTab = spreadsheet.bankTab;
    const who =
      item.person === 'A' ? config.personAName || 'Pessoa A' : config.personBName || 'Pessoa B';
    setConfirmRequest({
      title: 'Atualizar movimentação bancária?',
      description: `A linha ${item.rowIndex} da aba "${bankTab}" será alterada.`,
      details: [
        `${who} (${item.person}) · ${item.description} · ${item.type} · ${item.method} · ${formatBRL(item.amount)}`,
      ],
      confirmLabel: 'Confirmar alteração',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        await updateBankTransaction(activeToken, spreadsheet.spreadsheetId, bankTab, item);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Movimentação atualizada.');
      },
    });
  };

  const requestDeleteBank = (item: BankTransaction) => {
    const tab = spreadsheet?.tabs.find((t) => t.title === spreadsheet.bankTab);
    if (!spreadsheet || !tab) return;
    const who =
      item.person === 'A' ? config.personAName || 'Pessoa A' : config.personBName || 'Pessoa B';
    setConfirmRequest({
      title: 'Excluir movimentação bancária?',
      description: `A linha ${item.rowIndex} ("${item.description}") será removida permanentemente e o saldo de ${who} (${item.person}) será recalculado.`,
      details: [`${who} (${item.person}) · ${item.description} · ${item.type} · ${formatBRL(item.amount)}`],
      confirmLabel: 'Excluir',
      destructive: true,
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        await deleteSheetRow(activeToken, spreadsheet.spreadsheetId, tab.sheetId, item.rowIndex);
        await loadAllData(activeToken, spreadsheet);
        notify('success', 'Movimentação excluída.');
      },
    });
  };

  // --- BULK IMPORT (with confirmation) ---
  const requestImportFixed = (items: NewFixedBill[]) => {
    if (!spreadsheet?.fixedTab) return;
    setConfirmRequest({
      title: `Importar ${items.length} conta(s) fixa(s)?`,
      description: `As linhas serão adicionadas ao final da aba "${spreadsheet.fixedTab}".`,
      details: [`Soma: ${formatBRL(items.reduce((s, i) => s + i.amount, 0))}`],
      confirmLabel: 'Confirmar importação',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken || !spreadsheet.fixedTab) return;
        await appendFixedBills(activeToken, spreadsheet.spreadsheetId, spreadsheet.fixedTab, items);
        await loadAllData(activeToken, spreadsheet);
        setActiveView('fixed');
        notify('success', `${items.length} conta(s) fixa(s) importada(s).`);
      },
    });
  };

  const requestImportInvestments = (items: NewInvestmentItem[]) => {
    if (!spreadsheet?.investmentsTab) return;
    setConfirmRequest({
      title: `Importar ${items.length} investimento(s)?`,
      description: `As linhas serão adicionadas ao final da aba "${spreadsheet.investmentsTab}".`,
      details: [`Soma: ${formatBRL(items.reduce((s, i) => s + i.amount, 0))}`],
      confirmLabel: 'Confirmar importação',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken || !spreadsheet.investmentsTab) return;
        await appendInvestments(
          activeToken,
          spreadsheet.spreadsheetId,
          spreadsheet.investmentsTab,
          items
        );
        await loadAllData(activeToken, spreadsheet);
        setActiveView('investments');
        notify('success', `${items.length} investimento(s) importado(s).`);
      },
    });
  };

  const requestImportCard = (items: NewJointCardItem[]) => {
    if (!spreadsheet?.cardTab) return;
    setConfirmRequest({
      title: `Importar ${items.length} compra(s) do cartão?`,
      description: `As linhas serão adicionadas ao final da aba "${spreadsheet.cardTab}".`,
      details: [`Soma: ${formatBRL(items.reduce((s, i) => s + i.amount, 0))}`],
      confirmLabel: 'Confirmar importação',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken || !spreadsheet.cardTab) return;
        await appendJointCardItems(
          activeToken,
          spreadsheet.spreadsheetId,
          spreadsheet.cardTab,
          items
        );
        await loadAllData(activeToken, spreadsheet);
        setActiveView('card');
        notify('success', `${items.length} compra(s) importada(s) para o cartão conjunto.`);
      },
    });
  };

  const requestRepairSummaryTab = () => {
    if (!spreadsheet?.summaryTab) return;
    const summaryTab = spreadsheet.summaryTab;
    setConfirmRequest({
      title: `Atualizar fórmulas da aba "${summaryTab}"?`,
      description: `Apenas as células A1:D23 da aba "${summaryTab}" serão reescritas com as fórmulas corrigidas para o padrão ${spreadsheet.locale}. Nenhum lançamento será apagado.`,
      details: [
        `Pessoa A: ${config.personAName}`,
        `Pessoa B: ${config.personBName}`,
        `Mês de referência: ${monthKey}`,
        `Contas Fixas, Investimentos e Cartão Conjunto não serão alterados`,
      ],
      confirmLabel: 'Atualizar fórmulas',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        const freshMeta = await fetchSpreadsheetMetadata(activeToken, spreadsheet.spreadsheetId);
        await repairSettlementTab(activeToken, freshMeta, monthKey, config);
        setSpreadsheet(freshMeta);
        notify('success', `Fórmulas da aba "${summaryTab}" atualizadas sem alterar seus lançamentos.`);
      },
    });
  };

  const requestInitializeTabs = () => {
    if (!spreadsheet) return;
    const existing = new Set(spreadsheet.tabs.map((t) => t.title));
    const missing = [
      'Acerto',
      'Contas Fixas',
      'Investimentos',
      'Cartão Conjunto',
      'Conta Bancária',
      'Cartões Pessoais',
      'Cartão Mercado',
    ].filter((t) => !existing.has(t));
    if (missing.length === 0) return;

    setConfirmRequest({
      title: 'Criar abas otimizadas?',
      description: `Serão criadas ${missing.length} nova(s) aba(s) em "${spreadsheet.title}" sem apagar suas abas atuais.`,
      details: missing.map((m) => `+ Aba "${m}"`),
      confirmLabel: 'Criar abas',
      onConfirm: async () => {
        const activeToken = requireToken();
        if (!activeToken) return;
        const updated = await addHouseholdTabsToExisting(
          activeToken,
          spreadsheet,
          monthKey,
          config
        );
        setSpreadsheet(updated);
        await loadAllData(activeToken, updated);
        notify('success', 'Abas otimizadas adicionadas com sucesso.');
      },
    });
  };

  const executeConfirmed = async () => {
    if (!confirmRequest) return;
    setBusyAction(true);
    try {
      await confirmRequest.onConfirm();
      setConfirmRequest(null);
    } catch (err) {
      setConfirmRequest(null);
      if (err instanceof SheetsAuthError) handleAuthExpired(err.message);
      else notify('error', err instanceof Error ? err.message : 'Erro ao atualizar a planilha.');
    } finally {
      setBusyAction(false);
    }
  };

  const prevMonthKey = useMemo(() => shiftMonthKey(monthKey, -1), [monthKey]);
  const nextMonthKey = useMemo(() => shiftMonthKey(monthKey, 1), [monthKey]);

  const monthFixed = useMemo(
    () => fixedBills.filter((b) => getMonthKeyFromDate(b.date) === monthKey),
    [fixedBills, monthKey]
  );
  const prevMonthFixed = useMemo(
    () => fixedBills.filter((b) => getMonthKeyFromDate(b.date) === prevMonthKey),
    [fixedBills, prevMonthKey]
  );
  const monthInvestments = useMemo(
    () => investments.filter((i) => getMonthKeyFromDate(i.date) === monthKey),
    [investments, monthKey]
  );
  const prevMonthInvestments = useMemo(
    () => investments.filter((i) => getMonthKeyFromDate(i.date) === prevMonthKey),
    [investments, prevMonthKey]
  );
  const monthCard = useMemo(
    () => cardItems.filter((c) => getMonthKeyFromDate(c.date) === monthKey),
    [cardItems, monthKey]
  );
  const nextMonthCardForecast = useMemo(() => {
    let total = 0;
    let shareA = 0;
    let shareB = 0;
    for (const c of cardItems) {
      if (getMonthKeyFromDate(c.date) !== nextMonthKey) continue;
      total += c.amount;
      if (c.owner === 'A') shareA += c.amount;
      else if (c.owner === 'B') shareB += c.amount;
      else {
        shareA += c.amount / 2;
        shareB += c.amount / 2;
      }
    }
    return { total, shareA, shareB };
  }, [cardItems, nextMonthKey]);

  const nextMonthMarketForecast = useMemo(() => {
    let total = 0;
    let totalA = 0;
    let totalB = 0;
    for (const item of marketCardItems) {
      if (item.billingMonth !== nextMonthKey) continue;
      total += item.amount;
      if (item.person === 'A') totalA += item.amount;
      else totalB += item.amount;
    }
    return { total, totalA, totalB };
  }, [marketCardItems, nextMonthKey]);

  const bankBalances = useMemo(() => {
    let balanceA = bankInitialBalanceA;
    let balanceB = bankInitialBalanceB;
    for (const t of bankTransactions) {
      const delta = t.type === 'Entrada' ? t.amount : -t.amount;
      if (t.person === 'A') balanceA += delta;
      else balanceB += delta;
    }
    return { balanceA, balanceB };
  }, [bankInitialBalanceA, bankInitialBalanceB, bankTransactions]);

  const settlement = useMemo(
    () => computeMonthlySettlement(monthFixed, monthInvestments, monthCard, config),
    [monthFixed, monthInvestments, monthCard, config]
  );

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label || 'Acerto do mês';

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] text-sm text-slate-500">
        Carregando...
      </div>
    );
  }

  if (!user || !token) {
    return (
      <WelcomeScreen
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        error={authError}
        returningEmail={returningEmail}
      />
    );
  }

  if (!spreadsheet || showSetup) {
    return (
      <SheetSetupScreen
        userEmail={user.email || ''}
        userName={user.displayName || ''}
        canCancel={Boolean(spreadsheet)}
        onCancel={() => {
          setShowSetup(false);
          setSetupError(null);
        }}
        onLogout={handleLogout}
        onCreateNew={handleCreateSpreadsheet}
        onConnectExisting={handleConnectExisting}
        onListDriveSheets={handleListDriveSheets}
        busy={busyAction}
        error={setupError}
      />
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F7F8FA] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center border-b border-slate-200 px-6">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            Fluxo
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 space-y-3">
          <div className="space-y-0.5">
            <p className="truncate text-xs font-medium text-slate-900" title={spreadsheet.title}>
              {spreadsheet.title}
            </p>
            <a
              href={spreadsheet.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-teal-700 hover:text-teal-800"
            >
              Abrir no Google Sheets
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-800">
                {user.displayName || 'Conta Google'}
              </p>
              <p className="truncate text-[11px] text-slate-500">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sair"
              aria-label="Sair da conta Google"
              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
              <span className="font-display text-lg font-bold text-slate-900">Fluxo</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-teal-50 text-teal-800'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-4 flex items-center justify-between">
              <span className="truncate text-xs text-slate-600">{user.email}</span>
              <button
                type="button"
                onClick={handleLogout}
                className="text-xs font-medium text-slate-700 hover:text-slate-900"
              >
                Sair
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline truncate max-w-[200px] text-slate-500">
                {spreadsheet.title}
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loadingData || busyAction}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingData || busyAction ? 'animate-spin' : ''}`}
              />
              Sincronizar
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 space-y-6">
          {activeView !== 'structure' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
                  aria-label="Mês anterior"
                  className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[160px] px-2 text-center font-display text-sm font-semibold text-slate-900 whitespace-nowrap">
                  {formatMonthLabel(monthKey)}
                </span>
                <button
                  type="button"
                  onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
                  aria-label="Próximo mês"
                  className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {monthKey !== getCurrentMonthKey() && (
                <button
                  type="button"
                  onClick={() => setMonthKey(getCurrentMonthKey())}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
                >
                  Ir para mês atual
                </button>
              )}
            </div>
          )}

          {toast && (
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
                toast.kind === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Fechar aviso"
                className="rounded p-0.5 opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeView === 'settlement' && (
            <SettlementView
              monthKey={monthKey}
              nextMonthKey={nextMonthKey}
              settlement={settlement}
              config={config}
              hasSummaryTab={Boolean(spreadsheet.summaryTab)}
              hasBankTab={Boolean(spreadsheet.bankTab)}
              bankBalanceA={bankBalances.balanceA}
              bankBalanceB={bankBalances.balanceB}
              nextMonthCardTotal={nextMonthCardForecast.total}
              nextMonthCardShareA={nextMonthCardForecast.shareA}
              nextMonthCardShareB={nextMonthCardForecast.shareB}
              hasMarketCardTab={Boolean(spreadsheet.marketCardTab)}
              nextMonthMarketTotal={nextMonthMarketForecast.total}
              nextMonthMarketA={nextMonthMarketForecast.totalA}
              nextMonthMarketB={nextMonthMarketForecast.totalB}
              loading={loadingData}
              busy={busyAction}
              onSaveConfig={requestSaveConfig}
              onRepairSummaryTab={requestRepairSummaryTab}
              onSelectMonth={setMonthKey}
              onNavigate={setActiveView}
            />
          )}

          {activeView === 'bank' && (
            <BankBalanceView
              monthKey={monthKey}
              config={config}
              initialBalanceA={bankInitialBalanceA}
              initialBalanceB={bankInitialBalanceB}
              transactions={bankTransactions}
              hasTab={Boolean(spreadsheet.bankTab)}
              loading={loadingData}
              busy={busyAction}
              onSaveInitialBalance={requestSaveBankInitialBalance}
              onAdd={handleAddBank}
              onUpdate={requestUpdateBank}
              onDelete={requestDeleteBank}
              onInitializeTabs={requestInitializeTabs}
            />
          )}

          {activeView === 'fixed' && (
            <FixedBillsView
              monthKey={monthKey}
              items={monthFixed}
              previousMonthItems={prevMonthFixed}
              config={config}
              hasTab={Boolean(spreadsheet.fixedTab)}
              loading={loadingData}
              busy={busyAction}
              onAdd={handleAddFixed}
              onUpdate={requestUpdateFixed}
              onDelete={requestDeleteFixed}
              onInitializeTabs={requestInitializeTabs}
            />
          )}

          {activeView === 'investments' && (
            <InvestmentsView
              monthKey={monthKey}
              items={monthInvestments}
              previousMonthItems={prevMonthInvestments}
              config={config}
              hasTab={Boolean(spreadsheet.investmentsTab)}
              loading={loadingData}
              busy={busyAction}
              onAdd={handleAddInvestments}
              onUpdate={requestUpdateInvestment}
              onDelete={requestDeleteInvestment}
              onInitializeTabs={requestInitializeTabs}
            />
          )}

          {activeView === 'card' && (
            <JointCardView
              monthKey={monthKey}
              items={monthCard}
              allItems={cardItems}
              config={config}
              hasTab={Boolean(spreadsheet.cardTab)}
              loading={loadingData}
              busy={busyAction}
              onAdd={handleAddCard}
              onUpdate={requestUpdateCard}
              onDelete={requestDeleteCard}
              onSelectMonth={setMonthKey}
              onInitializeTabs={requestInitializeTabs}
            />
          )}

          {activeView === 'personalCards' && (
            <PersonalCardsView
              spreadsheetId={spreadsheet.spreadsheetId}
              monthKey={monthKey}
              allItems={personalCardItems}
              config={config}
              hasTab={Boolean(spreadsheet.personalCardsTab)}
              loading={loadingData}
              busy={busyAction}
              onAdd={handleAddPersonalCard}
              onUpdate={requestUpdatePersonalCard}
              onDelete={requestDeletePersonalCard}
              onSelectMonth={setMonthKey}
              onInitializeTabs={requestInitializeTabs}
            />
          )}

          {activeView === 'marketCard' && (
            <MarketCardView
              monthKey={monthKey}
              allItems={marketCardItems}
              config={config}
              hasTab={Boolean(spreadsheet.marketCardTab)}
              loading={loadingData}
              busy={busyAction}
              onAdd={handleAddMarketCard}
              onUpdate={requestUpdateMarketCard}
              onDelete={requestDeleteMarketCard}
              onSelectMonth={setMonthKey}
              onInitializeTabs={requestInitializeTabs}
            />
          )}

          {activeView === 'import' && (
            <ImportView
              monthKey={monthKey}
              hasFixedTab={Boolean(spreadsheet.fixedTab)}
              hasInvestmentsTab={Boolean(spreadsheet.investmentsTab)}
              hasCardTab={Boolean(spreadsheet.cardTab)}
              busy={busyAction}
              onImportFixed={requestImportFixed}
              onImportInvestments={requestImportInvestments}
              onImportCard={requestImportCard}
            />
          )}

          {activeView === 'structure' && (
            <StructureView
              spreadsheet={spreadsheet}
              busy={busyAction}
              onInitializeTabs={requestInitializeTabs}
              onRepairSummaryTab={requestRepairSummaryTab}
              onSwitchSpreadsheet={() => {
                setSetupError(null);
                setShowSetup(true);
              }}
              onRefresh={handleRefresh}
            />
          )}
        </main>
      </div>

      <ConfirmModal
        request={confirmRequest}
        busy={busyAction}
        onCancel={() => setConfirmRequest(null)}
        onConfirm={executeConfirmed}
      />
    </div>
  );
}
