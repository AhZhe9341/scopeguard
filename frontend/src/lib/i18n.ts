import type { StorageLike } from "./csrf-storage";
import type { WorkflowStepId } from "./workbench-guidance";

export type Locale = "zh-CN" | "en-US";

const LOCALE_STORAGE_KEY = "scopeguard.locale";

function normalizeLocale(raw?: string | null): Locale | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned.startsWith("en")) return "en-US";
  if (cleaned.startsWith("zh")) return "zh-CN";
  return null;
}

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function resolveInitialLocale(
  preferredLocale?: string | null,
  storedLocale?: string | null,
): Locale {
  return normalizeLocale(storedLocale) ?? normalizeLocale(preferredLocale) ?? "zh-CN";
}

export function loadLocalePreference(storage?: StorageLike): Locale | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    return normalizeLocale(target.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveLocalePreference(locale: Locale, storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage errors in restricted browser privacy modes.
  }
}

export interface WorkbenchMessages {
  topbar: {
    title: string;
    subtitle: string;
    checkingSession: string;
    languageLabel: string;
  };
  toast: {
    dismiss: string;
  };
  auth: {
    heading: string;
    intro: string;
    emailLabel: string;
    passwordLabel: string;
    showPassword: string;
    hidePassword: string;
    submitIdle: string;
    submitBusy: string;
    sessionCsrfMissing: string;
    loginFailed: string;
    logoutFailed: string;
    signedInAs: (email: string) => string;
    signedOut: string;
  };
  header: {
    regionLabel: string;
    rolesLabel: string;
    opportunityLabel: string;
    loadIdle: string;
    loadBusy: string;
    switchReady: string;
    pendingSwitchHint: (activeCode: string) => string;
    signOutIdle: string;
    signOutBusy: string;
    kpiOpportunity: string;
    kpiDocuments: string;
    kpiRisk: string;
    kpiPendingApprovals: string;
    notEvaluated: string;
  };
  stepper: {
    regionLabel: string;
    progressLabel: (completed: number, total: number) => string;
    nextPrefix: string;
    allDoneText: string;
    stepLabels: Record<WorkflowStepId, string>;
    stepHints: Record<WorkflowStepId, string>;
    statusCompleted: string;
    statusCurrent: string;
    statusUpcoming: string;
  };
  documents: {
    heading: string;
    countBadge: (count: number) => string;
    helperIntro: string;
    dropzoneTitle: string;
    dropzoneHint: string;
    chooseFile: string;
    fillSample: string;
    titleLabel: string;
    contentLabel: string;
    contentPlaceholder: string;
    advancedSummary: string;
    filenameLabel: string;
    mimeLabel: string;
    submitIdle: string;
    submitBusy: string;
    stagedHeading: string;
    stagedNote: string;
    itemEntryLabel: (index: number) => string;
    itemTitleLine: (title: string) => string;
    emptyState: (code: string) => string;
    download: string;
    removeLabel: string;
    removingLabel: string;
    fileLoadedStatus: (filename: string) => string;
    fileReadError: string;
    sampleTitle: string;
    sampleFilename: string;
    sampleContent: string;
    sampleLoadedStatus: string;
    uploadedStatus: (filename: string) => string;
    removedStatus: (filename: string) => string;
    uploadFailed: string;
    removeFailed: string;
  };
  scope: {
    heading: string;
    riskBadge: (level: string) => string;
    requirementsLabel: string;
    requirementsHint: string;
    fillSample: string;
    evaluateIdle: string;
    evaluateBusy: string;
    baseCostLabel: string;
    effortDaysLabel: string;
    flagsLabel: string;
    noFlagsText: string;
    emptyState: string;
    sampleRequirements: string;
    evaluatedStatus: (level: string) => string;
    evaluateFailed: string;
  };
  quote: {
    heading: string;
    baseCostFromScope: string;
    baseCostDefault: string;
    baseCostPrefix: string;
    pricingRuleNote: string;
    missingScopeCallout: string;
    jumpToScope: string;
    discountLabel: string;
    targetMarginLabel: string;
    calculateIdle: string;
    calculateBusy: string;
    statusLabel: string;
    quotedTotalLabel: string;
    projectedMarginLabel: string;
    approvalGateLabel: string;
    gaugeHeading: string;
    gaugeActual: (pct: string) => string;
    gaugeTarget: (pct: string) => string;
    gaugeAbove: (delta: string) => string;
    gaugeBelow: (delta: string) => string;
    badgeLabels: Record<"APPROVED" | "REJECTED" | "REQUIRED" | "CLEARED", string>;
    gateLabels: Record<"APPROVED" | "REJECTED" | "REQUIRED" | "CLEARED", string>;
    createdApprovalRequired: string;
    createdAutoCleared: string;
    calculateFailed: string;
  };
  approvals: {
    heading: string;
    pendingBadge: (count: number) => string;
    emptyTitle: string;
    emptyBody: string;
    approve: string;
    reject: string;
    submitting: string;
    viewOnlyHint: string;
    statusLabels: Record<string, string>;
    decidedStatus: (decision: string) => string;
    decideFailed: string;
  };
  catalog: {
    heading: string;
    expandHint: string;
    filterLabel: string;
    filterPlaceholder: string;
    allCategories: string;
    clear: string;
    emptyFilter: (query: string) => string;
    effortUnit: string;
  };
  context: {
    loadedStatus: (code: string) => string;
    loadFailed: string;
  };
}

const ZH_MESSAGES: WorkbenchMessages = {
  topbar: {
    title: "ScopeGuard V1 — 售前范围与报价治理工作台",
    subtitle: "按步骤完成需求录入、范围风险评估、报价毛利护栏校验与审批流转。",
    checkingSession: "正在验证当前登录会话...",
    languageLabel: "界面语言",
  },
  toast: {
    dismiss: "关闭提示",
  },
  auth: {
    heading: "登录工作台",
    intro: "请使用 ScopeGuard 账号登录；本地体验可使用 .env.local 中配置的管理员账号。",
    emailLabel: "工作邮箱",
    passwordLabel: "密码",
    showPassword: "显示密码",
    hidePassword: "隐藏密码",
    submitIdle: "登录",
    submitBusy: "正在登录...",
    sessionCsrfMissing: "会话安全令牌不可用，请重新登录。",
    loginFailed: "登录失败，请检查账号或密码。",
    logoutFailed: "退出登录失败，请重试。",
    signedInAs: (email) => `已登录：${email}`,
    signedOut: "已安全退出登录。",
  },
  header: {
    regionLabel: "当前商机上下文与会话概览",
    rolesLabel: "当前角色",
    opportunityLabel: "商机编号",
    loadIdle: "加载商机",
    loadBusy: "正在加载...",
    switchReady: "切换并加载",
    pendingSwitchHint: (activeCode) =>
      `已修改编号但尚未加载，下方数据仍属于 ${activeCode}，请点击“切换并加载”。`,
    signOutIdle: "退出登录",
    signOutBusy: "正在退出...",
    kpiOpportunity: "当前激活商机",
    kpiDocuments: "已暂存文档",
    kpiRisk: "最新范围风险",
    kpiPendingApprovals: "待处理审批",
    notEvaluated: "尚未评估",
  },
  stepper: {
    regionLabel: "售前治理操作步骤",
    progressLabel: (completed, total) => `已完成 ${completed}/${total} 步`,
    nextPrefix: "下一步建议：",
    allDoneText: "当前商机已完成从需求录入到报价治理的全流程校验。",
    stepLabels: {
      documents: "1. 录入需求文档",
      scope: "2. 范围风险评估",
      quote: "3. 报价毛利护栏",
      approval: "4. 审批结论",
    },
    stepHints: {
      documents: "上传或选择一份客户 RFP 文本，也可以点“填入示例文档”快速体验。",
      scope: "核对客户需求清单并点击“执行范围评估”，自动计算基准工时与成本。",
      quote: "设置折扣与目标毛利红线，点击“计算报价并校验护栏”确认是否需要审批。",
      approval: "右侧审批队列中有待处理审批单，请审批人确认通过或驳回。",
    },
    statusCompleted: "已完成",
    statusCurrent: "当前推荐",
    statusUpcoming: "待处理",
  },
  documents: {
    heading: "1. 需求文档录入（RFP / Scope）",
    countBadge: (count) => `已上传 ${count} 份`,
    helperIntro: "直接拖入本地文本文件，或粘贴客户需求摘要即可暂存到当前商机。",
    dropzoneTitle: "拖拽 .md / .txt / .csv / .json 文件到此处，或点击选择文件",
    dropzoneHint: "选择文件后将自动填充标题、文件名与正文，无需手动填写技术字段。",
    chooseFile: "选择本地文件",
    fillSample: "填入示例文档",
    titleLabel: "文档标题",
    contentLabel: "需求正文内容",
    contentPlaceholder: "粘贴客户 RFP 摘要、关键功能诉求或交付边界...",
    advancedSummary: "高级文件属性（文件名与 MIME 类型，默认自动推断）",
    filenameLabel: "文件名",
    mimeLabel: "MIME 类型",
    submitIdle: "暂存并上传文档",
    submitBusy: "正在上传...",
    stagedHeading: "已暂存文档列表",
    stagedNote: "历史记录会随商机保留；如误传文件，可直接点击右侧「移除」删除，或重新上传替代。",
    itemEntryLabel: (index) => `记录 #${index}`,
    itemTitleLine: (title) => `标题：${title}`,
    emptyState: (code) => `商机 ${code} 暂未上传文档，请先在上方选择文件或填入示例。`,
    download: "下载",
    removeLabel: "移除",
    removingLabel: "移除中…",
    removedStatus: (filename) => `已移除文档 ${filename}。`,
    removeFailed: "移除文档失败",
    fileLoadedStatus: (filename) => `已读取本地文件 ${filename}，确认无误后点击上传。`,
    fileReadError: "读取本地文件失败，请确认文件为可读文本格式。",
    sampleTitle: "金融客户企业级 SSO 与审计需求说明",
    sampleFilename: "enterprise-sso-rfp.md",
    sampleContent:
      "客户要求 6 周内完成企业单点登录（SSO）对接、操作审计日志导出及多角色审批权限管控。",
    sampleLoadedStatus: "已填入示例 RFP 文档，可直接点击“暂存并上传文档”。",
    uploadedStatus: (filename) => `文档 ${filename} 上传成功。`,
    uploadFailed: "文档上传失败，请重试。",
  },
  scope: {
    heading: "2. 范围与风险评估",
    riskBadge: (level) => `风险等级：${level}`,
    requirementsLabel: "客户需求条目（每行一条）",
    requirementsHint: "系统会匹配标准能力目录，自动汇总预估人天、基准成本与护栏告警项。",
    fillSample: "填入示例需求",
    evaluateIdle: "执行范围评估",
    evaluateBusy: "正在评估...",
    baseCostLabel: "预估基准成本",
    effortDaysLabel: "预估总人天",
    flagsLabel: "护栏告警数",
    noFlagsText: "无范围护栏告警",
    emptyState: "当前商机还没有评估记录，点击“执行范围评估”生成基准成本。",
    sampleRequirements: "SSO Authentication\nAudit Logging & Compliance Export\nCustom ERP Connector",
    evaluatedStatus: (level) => `范围评估完成（风险等级：${level}）。`,
    evaluateFailed: "范围评估失败，请检查输入后重试。",
  },
  quote: {
    heading: "3. 报价与毛利护栏校验",
    baseCostFromScope: "来自第 2 步范围评估",
    baseCostDefault: "未评估默认基准价",
    baseCostPrefix: "当前计算基准成本：",
    pricingRuleNote:
      "计算说明：系统先按折扣折算报价与预计毛利；若预计毛利低于目标红线，会自动推送至右侧第 4 步审批队列。",
    missingScopeCallout:
      "当前商机尚未执行第 2 步范围评估，试算将暂用默认基准价 $5,000.00。建议先评估范围以获得准确成本。",
    jumpToScope: "先去第 2 步评估",
    discountLabel: "客户折扣 %",
    targetMarginLabel: "目标毛利红线 %",
    calculateIdle: "计算报价并校验护栏",
    calculateBusy: "正在计算...",
    statusLabel: "报价状态",
    quotedTotalLabel: "对外报价总额",
    projectedMarginLabel: "预计毛利率",
    approvalGateLabel: "治理放行结论",
    gaugeHeading: "毛利护栏对比（实际毛利 vs 目标红线）",
    gaugeActual: (pct) => `预计毛利 ${pct}%`,
    gaugeTarget: (pct) => `目标红线 ${pct}%`,
    gaugeAbove: (delta) => `达标：高于目标红线 +${delta}%`,
    gaugeBelow: (delta) => `触发护栏：低于目标红线 ${delta}%`,
    badgeLabels: {
      APPROVED: "审批已通过",
      REJECTED: "审批已驳回",
      REQUIRED: "需升级审批",
      CLEARED: "毛利达标",
    },
    gateLabels: {
      APPROVED: "已获批放行",
      REJECTED: "已驳回（需调整报价）",
      REQUIRED: "等待审批人决策",
      CLEARED: "自动放行",
    },
    createdApprovalRequired: "报价已生成：毛利低于目标红线，已自动推送至右侧审批队列。",
    createdAutoCleared: "报价已生成：毛利符合护栏要求，无需额外审批。",
    calculateFailed: "报价计算失败，请检查折扣与目标毛利输入。",
  },
  approvals: {
    heading: "4. 审批队列",
    pendingBadge: (count) => `${count} 条待审批`,
    emptyTitle: "当前商机暂无审批单",
    emptyBody: "当第 3 步报价毛利低于目标红线时，系统会自动在此生成待审批记录。",
    approve: "批准通过",
    reject: "驳回报价",
    submitting: "处理中...",
    viewOnlyHint: "只读视图：当前账号缺少审批人角色，请联系审批经理或管理员处理。",
    statusLabels: {
      PENDING: "待审批",
      APPROVED: "已通过",
      REJECTED: "已驳回",
    },
    decidedStatus: (decision) =>
      decision === "APPROVED"
        ? "审批已批准，报价卡片状态已同步更新。"
        : "审批已驳回，报价卡片状态已同步更新。",
    decideFailed: "提交审批决策失败，请重试。",
  },
  catalog: {
    heading: "标准能力目录（参考）",
    expandHint: "展开查阅标准工时与人天单价",
    filterLabel: "按分类筛选",
    filterPlaceholder: "输入分类，例如 SECURITY、DATA",
    allCategories: "全部",
    clear: "清空",
    emptyFilter: (query) => `没有找到匹配“${query}”的能力项。`,
    effortUnit: "天",
  },
  context: {
    loadedStatus: (code) => `已切换并加载商机 ${code} 的上下文数据。`,
    loadFailed: "加载商机上下文失败，请重试。",
  },
};

const EN_MESSAGES: WorkbenchMessages = {
  topbar: {
    title: "ScopeGuard V1 — Pre-Sales Governance Workbench",
    subtitle: "Guided workflow for RFP intake, scope risk analysis, margin guardrails, and approvals.",
    checkingSession: "Checking active session...",
    languageLabel: "Interface language",
  },
  toast: {
    dismiss: "Dismiss notification",
  },
  auth: {
    heading: "Sign In",
    intro: "Sign in with your ScopeGuard account to manage scope, quotes, and approvals.",
    emailLabel: "Email",
    passwordLabel: "Password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    submitIdle: "Sign In",
    submitBusy: "Signing in...",
    sessionCsrfMissing: "Session CSRF token unavailable. Please sign in again.",
    loginFailed: "Login failed. Check your email and password.",
    logoutFailed: "Logout failed. Please try again.",
    signedInAs: (email) => `Signed in as ${email}`,
    signedOut: "Signed out safely.",
  },
  header: {
    regionLabel: "Opportunity context and session summary",
    rolesLabel: "Assigned roles",
    opportunityLabel: "Opportunity Code",
    loadIdle: "Load Context",
    loadBusy: "Loading...",
    switchReady: "Switch & Load",
    pendingSwitchHint: (activeCode) =>
      `Input changed but not loaded yet. Workspace data still reflects ${activeCode}.`,
    signOutIdle: "Sign Out",
    signOutBusy: "Signing out...",
    kpiOpportunity: "Active Opportunity",
    kpiDocuments: "Staged Documents",
    kpiRisk: "Latest Scope Risk",
    kpiPendingApprovals: "Pending Approvals",
    notEvaluated: "Not evaluated",
  },
  stepper: {
    regionLabel: "Governance workflow steps",
    progressLabel: (completed, total) => `${completed}/${total} completed`,
    nextPrefix: "Next recommended step: ",
    allDoneText: "All governance checks are complete for this opportunity.",
    stepLabels: {
      documents: "1. RFP Documents",
      scope: "2. Scope Evaluation",
      quote: "3. Quote Guardrail",
      approval: "4. Approval",
    },
    stepHints: {
      documents: "Drop a text RFP file or click Fill Sample Brief to stage your first document.",
      scope: "Review the customer requirements and run Scope Evaluation to estimate base cost.",
      quote: "Adjust discount and target margin, then calculate the quote against guardrails.",
      approval: "Review and decide pending approval requests in the Approval Queue.",
    },
    statusCompleted: "Done",
    statusCurrent: "Next",
    statusUpcoming: "Pending",
  },
  documents: {
    heading: "1. RFP & Scope Documents",
    countBadge: (count) => `${count} uploaded`,
    helperIntro: "Drop a plain-text RFP file or paste requirement notes to stage them for this deal.",
    dropzoneTitle: "Drop .md, .txt, .csv, or .json here, or choose a local file",
    dropzoneHint: "Automatically populates title, filename, and content without technical setup.",
    chooseFile: "Choose File",
    fillSample: "Fill Sample Brief",
    titleLabel: "Document Title",
    contentLabel: "Document Content",
    contentPlaceholder: "Paste customer RFP summary, key deliverables, or constraints...",
    advancedSummary: "Advanced file metadata (filename & MIME type, auto-inferred)",
    filenameLabel: "Filename",
    mimeLabel: "MIME Type",
    submitIdle: "Stage & Upload Document",
    submitBusy: "Uploading...",
    stagedHeading: "Staged Documents",
    stagedNote: "Records stay saved per opportunity; if you upload the wrong file, click Remove directly or upload a replacement.",
    itemEntryLabel: (index) => `Entry #${index}`,
    itemTitleLine: (title) => `Title: ${title}`,
    emptyState: (code) => `No documents uploaded for ${code} yet. Choose a file or load a sample above.`,
    download: "Download",
    removeLabel: "Remove",
    removingLabel: "Removing…",
    removedStatus: (filename) => `Removed document ${filename}.`,
    removeFailed: "Failed to remove document",
    fileLoadedStatus: (filename) => `Loaded ${filename}. Review and click Stage & Upload.`,
    fileReadError: "Could not read local file. Make sure it is a plain-text document.",
    sampleTitle: "Enterprise SSO & Audit Compliance RFP",
    sampleFilename: "enterprise-sso-rfp.md",
    sampleContent:
      "Customer requires enterprise SSO integration, immutable audit export, and role-based approval routing within 6 weeks.",
    sampleLoadedStatus: "Sample RFP loaded. Click Stage & Upload Document to continue.",
    uploadedStatus: (filename) => `Uploaded document ${filename}.`,
    uploadFailed: "Failed to upload document.",
  },
  scope: {
    heading: "2. Scope Evaluation",
    riskBadge: (level) => `Risk: ${level}`,
    requirementsLabel: "Customer Requirements (one item per line)",
    requirementsHint: "Matches requirements against the capability catalog to estimate effort, base cost, and risk flags.",
    fillSample: "Fill Sample Requirements",
    evaluateIdle: "Evaluate Scope",
    evaluateBusy: "Evaluating...",
    baseCostLabel: "Estimated Base Cost",
    effortDaysLabel: "Estimated Effort",
    flagsLabel: "Guardrail Flags",
    noFlagsText: "No scope guardrail flags",
    emptyState: "No scope assessment recorded yet for this opportunity.",
    sampleRequirements: "SSO Authentication\nAudit Logging & Compliance Export\nCustom ERP Connector",
    evaluatedStatus: (level) => `Scope evaluated (${level}).`,
    evaluateFailed: "Failed to evaluate scope.",
  },
  quote: {
    heading: "3. Quote & Margin Guardrail",
    baseCostFromScope: "from latest scope evaluation",
    baseCostDefault: "default fallback baseline",
    baseCostPrefix: "Base cost input: ",
    pricingRuleNote:
      "How it works: Discount and base cost determine quoted total and projected margin; margins below target automatically route to Step 4 approvals.",
    missingScopeCallout:
      "Scope has not been evaluated yet, so quoting will use the default $5,000.00 baseline. Run Step 2 first for an accurate cost.",
    jumpToScope: "Go to Step 2",
    discountLabel: "Discount %",
    targetMarginLabel: "Target Margin %",
    calculateIdle: "Calculate Quote",
    calculateBusy: "Calculating...",
    statusLabel: "Status",
    quotedTotalLabel: "Quoted Total",
    projectedMarginLabel: "Projected Margin",
    approvalGateLabel: "Approval Gate",
    gaugeHeading: "Margin vs. Guardrail Threshold",
    gaugeActual: (pct) => `Projected ${pct}%`,
    gaugeTarget: (pct) => `Target ${pct}%`,
    gaugeAbove: (delta) => `Meets guardrail: +${delta}% above target`,
    gaugeBelow: (delta) => `Below guardrail: ${delta}% under target`,
    badgeLabels: {
      APPROVED: "Approved",
      REJECTED: "Rejected",
      REQUIRED: "Approval Required",
      CLEARED: "Within Guardrail",
    },
    gateLabels: {
      APPROVED: "Approved",
      REJECTED: "Rejected",
      REQUIRED: "Escalation Required",
      CLEARED: "Auto-Cleared",
    },
    createdApprovalRequired: "Quote created with approval required due to margin guardrail.",
    createdAutoCleared: "Quote calculated within margin guardrail.",
    calculateFailed: "Failed to calculate quote.",
  },
  approvals: {
    heading: "4. Approval Queue",
    pendingBadge: (count) => `${count} pending`,
    emptyTitle: "No approval requests for this opportunity",
    emptyBody: "Quotes that fall below the target margin automatically create an escalation here.",
    approve: "Approve",
    reject: "Reject",
    submitting: "Saving...",
    viewOnlyHint: "View-only: requires an authorized approver role to decide.",
    statusLabels: {
      PENDING: "PENDING",
      APPROVED: "APPROVED",
      REJECTED: "REJECTED",
    },
    decidedStatus: (decision) => `Approval marked as ${decision}.`,
    decideFailed: "Failed to decide approval.",
  },
  catalog: {
    heading: "Capability Catalog (Reference)",
    expandHint: "Expand to browse effort baselines & daily rates",
    filterLabel: "Category Filter",
    filterPlaceholder: "e.g. SECURITY, DATA",
    allCategories: "All",
    clear: "Clear",
    emptyFilter: (query) => `No capabilities match "${query}".`,
    effortUnit: "d",
  },
  context: {
    loadedStatus: (code) => `Loaded context for ${code}.`,
    loadFailed: "Failed to load opportunity context.",
  },
};

export function getMessages(locale: Locale): WorkbenchMessages {
  return locale === "en-US" ? EN_MESSAGES : ZH_MESSAGES;
}
