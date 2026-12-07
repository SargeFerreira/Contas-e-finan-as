export type EntryStatus = 'Pago' | 'Pendente';
export type PayerOption = 'A' | 'B' | '50/50';
export type CardOwner = 'A' | 'B' | 'A+B';
export type CardBillPayer = 'A' | 'B' | 'Cada um paga sua parte';

export interface HouseholdConfig {
  personAName: string;
  personBName: string;
  cardBillPayer: CardBillPayer;
}

export const DEFAULT_HOUSEHOLD_CONFIG: HouseholdConfig = {
  personAName: 'Pessoa A',
  personBName: 'Pessoa B',
  cardBillPayer: 'A',
};

export interface FixedBill {
  id: string;
  rowIndex: number;
  date: string; // YYYY-MM-DD
  name: string;
  category: string;
  amount: number;
  paidBy: PayerOption;
  status: EntryStatus;
  notes: string;
}

export type NewFixedBill = Omit<FixedBill, 'id' | 'rowIndex'>;

export interface InvestmentItem {
  id: string;
  rowIndex: number;
  date: string; // YYYY-MM-DD
  name: string;
  amount: number;
  paidBy: PayerOption;
  status: EntryStatus;
  notes: string;
}

export type NewInvestmentItem = Omit<InvestmentItem, 'id' | 'rowIndex'>;

export interface JointCardItem {
  id: string;
  rowIndex: number;
  date: string; // YYYY-MM-DD
  description: string;
  owner: CardOwner; // A | B | A+B
  installment: string; // e.g., "1/3" or ""
  amount: number;
  notes: string;
}

export type NewJointCardItem = Omit<JointCardItem, 'id' | 'rowIndex'>;

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export type BankAccountOwner = 'A' | 'B';
export type BankTransactionType = 'Saída' | 'Entrada';
export type BankPaymentMethod = 'Pix' | 'Débito' | 'Transferência' | 'Dinheiro' | 'Outro';

export interface BankTransaction {
  id: string;
  rowIndex: number;
  date: string; // YYYY-MM-DD
  description: string;
  person: BankAccountOwner;
  type: BankTransactionType;
  amount: number;
  method: BankPaymentMethod;
  category: string;
  notes: string;
}

export type NewBankTransaction = Omit<BankTransaction, 'id' | 'rowIndex'>;

export interface PersonalCardItem {
  id: string;
  rowIndex: number;
  date: string; // YYYY-MM-DD
  person: BankAccountOwner; // A | B
  cardName: string;
  description: string;
  installment: string;
  amount: number;
  category: string;
  notes: string;
}

export type NewPersonalCardItem = Omit<PersonalCardItem, 'id' | 'rowIndex'>;

export interface MarketCardItem {
  id: string;
  rowIndex: number;
  purchaseDate: string; // YYYY-MM-DD
  billingMonth: string; // YYYY-MM (usually next month)
  person: BankAccountOwner; // A | B
  description: string;
  installment: string;
  amount: number;
  category: string;
  notes: string;
}

export type NewMarketCardItem = Omit<MarketCardItem, 'id' | 'rowIndex'>;

export interface ConnectedSpreadsheet {
  spreadsheetId: string;
  title: string;
  url: string;
  locale: string;
  tabs: SheetTabInfo[];
  summaryTab: string | null;
  fixedTab: string | null;
  investmentsTab: string | null;
  cardTab: string | null;
  bankTab: string | null;
  personalCardsTab: string | null;
  marketCardTab: string | null;
}

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export type AppView =
  | 'settlement'
  | 'bank'
  | 'fixed'
  | 'investments'
  | 'card'
  | 'personalCards'
  | 'marketCard'
  | 'import'
  | 'structure';

export interface ConfirmationRequest {
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}

export const FIXED_BILL_CATEGORIES = [
  'Moradia',
  'Utilidades',
  'Mercado',
  'Saúde',
  'Assinaturas',
  'Outros',
] as const;

export const FIXED_BILL_PRESETS: Array<{ name: string; category: string }> = [
  { name: 'Aluguel', category: 'Moradia' },
  { name: 'Água', category: 'Utilidades' },
  { name: 'Luz', category: 'Utilidades' },
  { name: 'Internet', category: 'Utilidades' },
  { name: 'Cartão de mercado', category: 'Mercado' },
  { name: 'Plano odontológico', category: 'Saúde' },
];

export const FIXED_HEADERS = [
  'ID',
  'Data',
  'Mês',
  'Conta',
  'Categoria',
  'Valor',
  'Quem pagou',
  'Status',
  'Observações',
] as const;

export const INVESTMENT_HEADERS = [
  'ID',
  'Data',
  'Mês',
  'Fundo / Aplicação',
  'Valor',
  'Quem aportou',
  'Status',
  'Observações',
] as const;

export const CARD_HEADERS = [
  'ID',
  'Data',
  'Mês',
  'Descrição',
  'Responsável',
  'Parcela',
  'Valor',
  'Parte A',
  'Parte B',
  'Observações',
] as const;

export const BANK_HEADERS = [
  'ID',
  'Data',
  'Descrição',
  'Pessoa',
  'Tipo',
  'Valor',
  'Forma',
  'Categoria',
  'Observações',
] as const;

export const BANK_PAYMENT_METHODS: BankPaymentMethod[] = [
  'Pix',
  'Débito',
  'Transferência',
  'Dinheiro',
  'Outro',
];

export const BANK_CATEGORIES = [
  'Alimentação',
  'Mercado',
  'Transporte',
  'Saúde',
  'Lazer',
  'Casa',
  'Salário / Renda',
  'Reembolso / Acerto',
  'Outros',
] as const;

export const PERSONAL_CARD_HEADERS = [
  'ID',
  'Data',
  'Mês',
  'Pessoa',
  'Cartão',
  'Descrição',
  'Parcela',
  'Valor',
  'Categoria',
  'Observações',
] as const;

export const PERSONAL_CARD_CATEGORIES = [
  'Compras',
  'Alimentação',
  'Transporte',
  'Saúde',
  'Lazer',
  'Assinaturas',
  'Vestuário',
  'Educação',
  'Outros',
] as const;

export const MARKET_CARD_HEADERS = [
  'ID',
  'Data da compra',
  'Mês da fatura',
  'Pessoa',
  'Descrição',
  'Parcela',
  'Valor',
  'Categoria',
  'Observações',
] as const;

export const MARKET_CARD_CATEGORIES = [
  'Supermercado',
  'Hortifruti',
  'Açougue',
  'Padaria',
  'Limpeza / Higiene',
  'Bebidas',
  'Pet',
  'Outros',
] as const;

export interface MonthlySettlement {
  fixedTotal: number;
  fixedHalf: number;
  fixedPaidByA: number;
  fixedPaidByB: number;
  fixedPendingCount: number;
  fixedPendingTotal: number;

  investTotal: number;
  investHalf: number;
  investPaidByA: number;
  investPaidByB: number;
  investPendingCount: number;
  investPendingTotal: number;

  cardOnlyA: number;
  cardOnlyB: number;
  cardShared: number;
  cardSharedHalf: number;
  cardTotal: number;
  cardShareA: number;
  cardShareB: number;
  cardPaidByA: number;
  cardPaidByB: number;

  grandTotal: number;
  shouldPayA: number;
  shouldPayB: number;
  actuallyPaidA: number;
  actuallyPaidB: number;
  /** Positive => B transfers to A; Negative => A transfers to B */
  netForA: number;
  transferFrom: 'A' | 'B' | null;
  transferTo: 'A' | 'B' | null;
  transferAmount: number;
}
