/**
 * DealDesk Context Engine — Business Teams (Sales / Finance / Legal / Procurement)
 * 自动解析 Jira 商单中的合同金额(ACV)、折扣率、账期与非标法务红线，动态生成跨部门审批路由矩阵。
 */

export function extractTextFromAdf(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(extractTextFromAdf).filter(Boolean).join(' ');
  const parts = [];
  if (typeof node.text === 'string') parts.push(node.text);
  if (Array.isArray(node.content)) parts.push(extractTextFromAdf(node.content));
  return parts.filter(Boolean).join(' ');
}

/**
 * 从自由文本中提取商业核心参数：ACV(美元)、折扣率(%)、账期(Net-X)
 */
export function parseCommercialTerms(text) {
  const raw = String(text || '');

  // 提取金额，例如 $120,000 / $85k / $1.2M / USD 50000
  let acvUsd = null;
  const moneyMatch = raw.match(/(?:\$|usd\s*)(\d+(?:,\d{3})*(?:\.\d+)?)\s*([km])?/i);
  if (moneyMatch) {
    let num = Number(moneyMatch[1].replaceAll(',', ''));
    const unit = (moneyMatch[2] || '').toLowerCase();
    if (unit === 'k') num *= 1000;
    if (unit === 'm') num *= 1000000;
    if (Number.isFinite(num)) acvUsd = Math.round(num);
  }

  // 提取折扣百分比，例如 25% discount / discount of 30%
  let discountPct = null;
  const discMatch =
    raw.match(/(\d{1,2}(?:\.\d+)?)\s*%\s*(?:discount|off|concession)/i) ||
    raw.match(/(?:discount|off)\s*(?:of\s*)?(\d{1,2}(?:\.\d+)?)\s*%/i);
  if (discMatch) {
    discountPct = Number(discMatch[1]);
  }

  // 提取账期，例如 Net-60 / Net 90
  let netDays = 30;
  const netMatch = raw.match(/\bnet[\s-]?(\d{2,3})\b/i);
  if (netMatch) {
    netDays = Number(netMatch[1]);
  }

  return { acvUsd, discountPct, netDays };
}

const REDLINE_RULES = [
  {
    id: 'liability-cap',
    severity: 'HIGH',
    team: 'Legal',
    title: 'Uncapped Liability / Indemnity Redline',
    regex: /\b(unlimited\s+liability|uncapped|liability\s+cap|indemnif|consequential\s+damages)\b/i,
    guidance: 'Legal Counsel must review liability cap exceptions before signature.'
  },
  {
    id: 'data-residency',
    severity: 'HIGH',
    team: 'InfoSec',
    title: 'Custom DPA / Data Residency Requirement',
    regex: /\b(dpa|data\s+residency|eu\s+only|soc\s*2|iso\s*27001|baa|gdpr|custom\s+security)\b/i,
    guidance: 'InfoSec must verify hosting region commitments and DPA addendum.'
  },
  {
    id: 'termination-convenience',
    severity: 'MEDIUM',
    team: 'Legal',
    title: 'Termination for Convenience / Opt-Out Clause',
    regex: /\b(termination\s+for\s+convenience|early\s+termination|opt-?out|30-day\s+cancel)\b/i,
    guidance: 'Verify revenue recognition impact and minimum commitment window.'
  },
  {
    id: 'auto-renewal-waiver',
    severity: 'LOW',
    team: 'Sales Ops',
    title: 'Non-Standard Renewal / Price-Lock Cap',
    regex: /\b(price\s*lock|cap\s+on\s+renewal|no\s+auto-?renew|multi-?year\s+cap)\b/i,
    guidance: 'Confirm renewal uplift cap aligns with Finance multi-year guidance.'
  }
];

/**
 * 综合评估 Jira 商单并输出跨部门审批路由矩阵
 */
export function evaluateDealTicket(issue, storedApprovals = []) {
  const fields = issue?.fields || {};
  const summary = String(fields.summary || '');
  const description = extractTextFromAdf(fields.description);
  const labels = Array.isArray(fields.labels) ? fields.labels.join(' ') : '';
  const commentsArr = fields.comment?.comments || [];
  const commentsText = commentsArr.map((c) => extractTextFromAdf(c.body)).join('\n');
  const corpus = [summary, description, labels, commentsText].filter(Boolean).join('\n');

  const terms = parseCommercialTerms(corpus);
  const redlines = [];

  for (const rule of REDLINE_RULES) {
    if (rule.regex.test(corpus)) {
      redlines.push({
        id: rule.id,
        severity: rule.severity,
        team: rule.team,
        title: rule.title,
        guidance: rule.guidance
      });
    }
  }

  if (terms.discountPct !== null && terms.discountPct > 20) {
    redlines.push({
      id: 'deep-discount',
      severity: terms.discountPct >= 30 ? 'HIGH' : 'MEDIUM',
      team: 'Finance',
      title: `Non-Standard Discount (${terms.discountPct}%)`,
      guidance: 'Discounts above 20% require Finance Controller & Sales VP sign-off.'
    });
  }

  if (terms.netDays > 45) {
    redlines.push({
      id: 'extended-payment',
      severity: terms.netDays >= 90 ? 'HIGH' : 'MEDIUM',
      team: 'Finance',
      title: `Extended Payment Terms (Net-${terms.netDays})`,
      guidance: 'Payment terms exceeding Net-45 require Finance cash-flow approval.'
    });
  }

  // 构建跨部门审批需求
  const requiredTeams = new Set();
  if ((terms.acvUsd !== null && terms.acvUsd >= 50000) || (terms.discountPct !== null && terms.discountPct > 15)) {
    requiredTeams.add('Sales VP');
  }
  if ((terms.discountPct !== null && terms.discountPct > 20) || terms.netDays > 45 || (terms.acvUsd !== null && terms.acvUsd >= 100000)) {
    requiredTeams.add('Finance');
  }
  for (const r of redlines) {
    if (r.team === 'Legal' || r.team === 'InfoSec') requiredTeams.add(r.team);
  }
  if (requiredTeams.size === 0) {
    requiredTeams.add('Sales Ops');
  }

  // 合并 Forge KVS 中记录的审批决定
  const latestByTeam = new Map();
  for (const rec of storedApprovals) {
    if (!latestByTeam.has(rec.team)) {
      latestByTeam.set(rec.team, rec);
    }
  }

  const approvalMatrix = [...requiredTeams].map((team) => {
    const rec = latestByTeam.get(team);
    return {
      team,
      status: rec ? rec.decision : 'PENDING',
      note: rec ? rec.note : 'Awaiting sign-off',
      decidedAt: rec ? rec.decidedAt : null
    };
  });

  const pendingCount = approvalMatrix.filter((a) => a.status === 'PENDING').length;
  const rejectedCount = approvalMatrix.filter((a) => a.status === 'REJECTED').length;
  const highRedlines = redlines.filter((r) => r.severity === 'HIGH').length;

  let dealStatus = 'FAST-TRACK';
  if (rejectedCount > 0 || (highRedlines > 0 && pendingCount > 0)) {
    dealStatus = 'ESCALATION REQUIRED';
  } else if (pendingCount > 0) {
    dealStatus = 'NEEDS APPROVALS';
  } else {
    dealStatus = 'READY TO SIGN';
  }

  let velocityScore = 100 - pendingCount * 15 - highRedlines * 14 - rejectedCount * 35;
  velocityScore = Math.max(10, Math.min(100, velocityScore));

  return {
    issueKey: issue?.key || 'UNKNOWN',
    summary: summary || '(Untitled deal)',
    status: fields.status?.name || 'Unknown',
    terms,
    redlines,
    approvalMatrix,
    pendingCount,
    rejectedCount,
    dealStatus,
    velocityScore,
    analyzedAt: new Date().toISOString()
  };
}

/**
 * 构造写入 Jira 的结构化 Deal Desk 商业审批摘要 ADF 评论
 */
export function buildDealBriefAdf(analysis) {
  const termLine = [
    analysis.terms.acvUsd !== null ? `ACV: $${analysis.terms.acvUsd.toLocaleString('en-US')}` : 'ACV: Not specified',
    analysis.terms.discountPct !== null ? `Discount: ${analysis.terms.discountPct}%` : 'Discount: Standard',
    `Payment Terms: Net-${analysis.terms.netDays}`
  ].join(' · ');

  const items = [
    `Commercial Terms — ${termLine}`,
    ...analysis.approvalMatrix.map(
      (a) => `[${a.status}] ${a.team}: ${a.note}`
    ),
    ...analysis.redlines.map(
      (r) => `[${r.severity} REDLINE · ${r.team}] ${r.title} — ${r.guidance}`
    )
  ];

  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [
          {
            type: 'text',
            text: `DealDesk Summary: ${analysis.dealStatus} (Score ${analysis.velocityScore}/100) — ${analysis.issueKey}`
          }
        ]
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: `Automated DealDesk routing brief generated at ${analysis.analyzedAt}:`
          }
        ]
      },
      {
        type: 'bulletList',
        content: items.map((line) => ({
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: line }] }]
        }))
      }
    ]
  };
}
