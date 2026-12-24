// Envelopes are a fork feature served only by the web host, so this adapter
// talks to /api/v1 directly instead of going through the command table.

import type {
  ActivityEnvelope,
  ApplyIncomeInput,
  EntryInput,
  Envelope,
  EnvelopeBill,
  EnvelopeBillInput,
  EnvelopeCategoryLink,
  EnvelopeEntry,
  EnvelopeFlow,
  EnvelopeInput,
  EnvelopeSnapshot,
  FundingRule,
  FundingRuleInput,
  MoveInput,
} from "../types/envelopes";

import { request as send } from "./request";

const BASE = "/api/v1/spending/envelopes";

const request = <T>(method: string, path: string, body?: unknown) =>
  send<T>(method, `${BASE}${path}`, body);

export const getEnvelopeSnapshot = (asOf?: string) =>
  request<EnvelopeSnapshot>("GET", `/snapshot${asOf ? `?asOf=${asOf}` : ""}`);

export const createEnvelope = (input: EnvelopeInput) => request<Envelope>("POST", "", input);
export const updateEnvelope = (id: string, input: EnvelopeInput) =>
  request<Envelope>("PUT", `/${id}`, input);
export const deleteEnvelope = (id: string) => request<void>("DELETE", `/${id}`);
export const replaceEnvelopeLinks = (id: string, links: EnvelopeCategoryLink[]) =>
  request<void>("PUT", `/${id}/links`, links);

export const createBill = (input: EnvelopeBillInput) =>
  request<EnvelopeBill>("POST", "/bills", input);
export const updateBill = (id: string, input: EnvelopeBillInput) =>
  request<EnvelopeBill>("PUT", `/bills/${id}`, input);
export const deleteBill = (id: string) => request<void>("DELETE", `/bills/${id}`);

export const listEntries = (envelopeId?: string) =>
  request<EnvelopeEntry[]>("GET", `/entries${envelopeId ? `?envelopeId=${envelopeId}` : ""}`);
export const listFlows = (envelopeId: string) =>
  request<EnvelopeFlow[]>("GET", `/flows?envelopeId=${envelopeId}`);
export const addEntry = (input: EntryInput) => request<EnvelopeEntry>("POST", "/entries", input);
export const deleteEntry = (id: string) => request<void>("DELETE", `/entries/${id}`);
export const moveMoney = (input: MoveInput) => request<EnvelopeEntry[]>("POST", "/move", input);

export const createRule = (input: FundingRuleInput) =>
  request<FundingRule>("POST", "/rules", input);
export const updateRule = (id: string, input: FundingRuleInput) =>
  request<FundingRule>("PUT", `/rules/${id}`, input);
export const deleteRule = (id: string) => request<void>("DELETE", `/rules/${id}`);
export const applyIncome = (input: ApplyIncomeInput) =>
  request<EnvelopeEntry[]>("POST", "/apply-income", input);
export const setActivityEnvelope = (activityId: string, envelope: ActivityEnvelope | null) =>
  request<void>("PUT", `/activity/${activityId}`, { envelope });
export const markBillPaid = (id: string, date?: string) =>
  request<EnvelopeBill>("POST", `/bills/${id}/paid`, { date: date ?? null });
