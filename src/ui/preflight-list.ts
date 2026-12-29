/** Readable filing-check messages for the eForms dashboard. */
import type { EformsStore, PreflightReport } from '../domain/index.ts';
import { escapeHtml } from './brand.ts';

function displayNames(store: EformsStore): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const person of [...store.payers, ...store.recipients]) names.set(person.id, person.legalName);
  store.forms.forEach((form, i) => {
    const recipient = names.get(form.recipientId);
    names.set(form.id, recipient ? form.payload.formType + ' for ' + recipient : 'Form ' + String(i + 1));
  });
  return names;
}

const FILING_MESSAGES: readonly (readonly [RegExp, string])[] = [
  [/^Invalid payer EIN:/i, 'Check the payer employer identification number.'],
  [/^Invalid recipient /i, 'Check the recipient tax identification number and type.'],
  [/^Social Security wages exceed /i, 'Social Security wages exceed the annual limit for this tax year.'],
  [/^Medicare tax \(.* differs from statutory calculation/i, 'Medicare tax differs from the expected amount. Review the calculation.'],
  [/^W-9 status is .*backup withholding applies$/i, 'The recipient W-9 has not been verified. Backup withholding of 24% applies.'],
  [/^IRIS\/EFW2 filing currently requires a US mailing address$/i, 'Electronic filing currently requires a US mailing address.'],
  [/^Referenced payer missing$/i, 'The payer for this form could not be found.'],
  [/^Referenced recipient missing$/i, 'The recipient for this form could not be found.'],
  [/Valid 5-character IRS (?:IRIS )?TCC is required for 1099\/1098 transmission/i, 'A five-character IRS transmitter code is required before sending 1099 or 1098 forms to the IRS.'],
  [/IRS SME?F027:.*$/i, 'Test filing credentials cannot be used for official filings. Use your official IRS transmitter code.'],
];

function friendlyFilingMessage(message: string, names: ReadonlyMap<string, string>): string {
  for (const [pattern, replacement] of FILING_MESSAGES) {
    if (pattern.test(message)) return replacement;
  }
  let out = message;
  for (const [id, name] of names) {
    if (/^(?:payer|recipient|form)-[0-9a-f-]{36}$/.test(id)) out = out.split(id).join(name);
  }
  return out.replace(/All preflight checks passed/gi, 'All filing checks passed');
}

type FilingIssue = PreflightReport["blockers"][number];

function issueSubject(issue: FilingIssue, names: ReadonlyMap<string, string>): string {
  if (!issue.entityId || issue.entityId === 'batch') return '';
  return escapeHtml(names.get(issue.entityId) ?? issue.entityId) + ': ';
}

function issueMessage(issue: FilingIssue, names: ReadonlyMap<string, string>): string {
  if (issue.code === 'NO_ACTIVE_FORMS') return issue.message.replace(/iris/gi, '1099').replace(/efw2/gi, 'W-2');
  return friendlyFilingMessage(issue.message, names);
}

function renderIssue(issue: FilingIssue, names: ReadonlyMap<string, string>): string {
  const severity = issue.severity === 'blocker' ? 'err' : 'warn';
  return '<li class="' + severity + '">' + issueSubject(issue, names) + escapeHtml(issueMessage(issue, names)) + '</li>';
}

/** Display filing checks with readable payer, recipient, and form names. */
export function renderPreflightList(report: PreflightReport, store: EformsStore): string {
  const issues = [...report.blockers, ...report.warnings];
  if (issues.length === 0) {
    return '<p class="ok">All filing checks passed. Ready to export your tax forms.</p>';
  }
  const names = displayNames(store);
  return '<ul>' + issues.map((issue) => renderIssue(issue, names)).join('') + '</ul>';
}
