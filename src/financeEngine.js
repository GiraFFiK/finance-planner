export const storagePrefix = "finance-planner-user-v1";

export const accumulationModes = {
  comfortable: {
    label: "Комфортный",
    rate: 0.35,
    range: "30-40%",
    description: "Мягкая нагрузка: больше свободных денег на месяц.",
  },
  optimal: {
    label: "Оптимальный",
    rate: 0.55,
    range: "50-60%",
    description: "Баланс скорости накопления и повседневного комфорта.",
  },
  aggressive: {
    label: "Агрессивный",
    rate: 0.75,
    range: "70-80%",
    description: "Быстрее к целям, но меньше гибкости в месяце.",
  },
};

export const defaultMode = "optimal";
export const defaultContributionMode = "income";

export const expenseCategories = [
  { id: "housing", label: "Жилье", color: "#3f74d7" },
  { id: "food", label: "Еда", color: "#149f9a" },
  { id: "transport", label: "Транспорт", color: "#e85b55" },
  { id: "communication", label: "Связь", color: "#8a6fd1" },
  { id: "credits", label: "Кредиты", color: "#b4564c" },
  { id: "subscriptions", label: "Подписки", color: "#f3a536" },
  { id: "health", label: "Здоровье", color: "#4a9f59" },
  { id: "clothes", label: "Одежда", color: "#bf669f" },
  { id: "fun", label: "Развлечения", color: "#d47a3a" },
  { id: "education", label: "Образование", color: "#5479bf" },
  { id: "other", label: "Прочее", color: "#68747d" },
];

export const priorityOptions = [
  { value: 3, label: "Высокий", weight: 5 },
  { value: 2, label: "Средний", weight: 3 },
  { value: 1, label: "Низкий", weight: 2 },
];

export const subscriptionPeriods = [
  { id: "monthly", label: "Ежемесячно", factor: 1 },
  { id: "quarterly", label: "Раз в квартал", factor: 1 / 3 },
  { id: "yearly", label: "Раз в год", factor: 1 / 12 },
  { id: "weekly", label: "Еженедельно", factor: 4.33 },
];

const priorityWeights = Object.fromEntries(priorityOptions.map((item) => [item.value, item.weight]));
const categoryById = Object.fromEntries(expenseCategories.map((category) => [category.id, category]));
const periodById = Object.fromEntries(subscriptionPeriods.map((period) => [period.id, period]));

export function clampNumber(value) {
  const next = Number(value);
  if (Number.isNaN(next) || next < 0) return 0;
  return Math.round(next);
}

export function makeId(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function displayName(person, fallback = "Без имени") {
  return person?.name?.trim() || fallback;
}

export function normalizeMember(member) {
  return {
    id: member.id,
    name: member.name || "",
    income: clampNumber(member.income),
    personalRequired: clampNumber(member.personalRequired),
    commonShare: clampNumber(member.commonShare),
    color: member.color || "#149f9a",
  };
}

export function normalizeExpense(expense) {
  return {
    id: expense.id,
    title: expense.title || "",
    category: expense.category || "other",
    plan: clampNumber(expense.plan ?? expense.amount),
    actual: clampNumber(expense.actual),
    ownerId: expense.ownerId || "",
    color: expense.color || categoryById[expense.category]?.color || "#68747d",
  };
}

export function normalizeGoal(goal) {
  return {
    id: goal.id,
    title: goal.title || "",
    type: goal.type || "shared",
    ownerId: goal.ownerId || "",
    target: clampNumber(goal.target),
    saved: clampNumber(goal.saved),
    priority: clampNumber(goal.priority) || 1,
    deadlineMonths: clampNumber(goal.deadlineMonths),
    budgetStatus: goal.budgetStatus || "",
    color: goal.color || "#149f9a",
  };
}

export function normalizeSubscription(subscription) {
  return {
    id: subscription.id,
    title: subscription.title || "",
    amount: clampNumber(subscription.amount),
    billDay: Math.min(Math.max(clampNumber(subscription.billDay) || 1, 1), 31),
    period: subscription.period || "monthly",
    ownerId: subscription.ownerId || "",
    active: subscription.active !== false,
  };
}

export function getSubscriptionMonthlyAmount(subscription) {
  if (!subscription.active) return 0;
  const period = periodById[subscription.period] || periodById.monthly;
  return Math.round(clampNumber(subscription.amount) * period.factor);
}

function getContributionShares(members, mode) {
  if (members.length === 0) return {};

  if (mode === "equal") {
    return Object.fromEntries(members.map((member) => [member.id, 1 / members.length]));
  }

  if (mode === "manual") {
    const manualTotal = members.reduce((sum, member) => sum + clampNumber(member.commonShare), 0);
    if (manualTotal > 0) {
      return Object.fromEntries(
        members.map((member) => [member.id, clampNumber(member.commonShare) / manualTotal]),
      );
    }
  }

  const totalIncome = members.reduce((sum, member) => sum + clampNumber(member.income), 0);
  if (totalIncome <= 0) {
    return Object.fromEntries(members.map((member) => [member.id, 1 / members.length]));
  }

  return Object.fromEntries(members.map((member) => [member.id, clampNumber(member.income) / totalIncome]));
}

function getGoalAllocation(goals, budget, members, contributionMode, deadlineExtraMonths = 0) {
  const activeGoals = goals
    .map((goal) => {
      const missing = Math.max(clampNumber(goal.target) - clampNumber(goal.saved), 0);
      const priorityWeight = priorityWeights[goal.priority] || 2;
      const remainingScale = Math.sqrt(Math.max(missing, 1) / 10000);
      return {
        ...goal,
        missing,
        allocationWeight: missing > 0 ? priorityWeight * Math.max(1, remainingScale) : 0,
      };
    })
    .filter((goal) => goal.missing > 0);

  const totalWeight = activeGoals.reduce((sum, goal) => sum + goal.allocationWeight, 0);
  const shares = getContributionShares(members, contributionMode);

  return Object.fromEntries(
    goals.map((goal) => {
      const missing = Math.max(clampNumber(goal.target) - clampNumber(goal.saved), 0);
      const weightedGoal = activeGoals.find((item) => item.id === goal.id);
      const recommended =
        budget > 0 && totalWeight > 0 && weightedGoal
          ? Math.min(Math.round((budget * weightedGoal.allocationWeight) / totalWeight), missing)
          : 0;
      const deadlineMonths = clampNumber(goal.deadlineMonths) + deadlineExtraMonths;
      const requiredMonthly = deadlineMonths > 0 && missing > 0 ? Math.ceil(missing / deadlineMonths) : 0;
      const monthsAtCurrent = recommended > 0 && missing > 0 ? Math.ceil(missing / recommended) : null;
      const feasible = requiredMonthly === 0 || recommended >= requiredMonthly;
      const status =
        missing <= 0
          ? "achieved"
          : requiredMonthly <= 0
            ? "no-deadline"
            : feasible
              ? "on-track"
              : recommended > 0 && recommended >= requiredMonthly * 0.75
                ? "risk"
                : "over-budget";
      const contributionByMember =
        goal.type === "shared"
          ? Object.fromEntries(members.map((member) => [member.id, Math.round(recommended * (shares[member.id] || 0))]))
          : { [goal.ownerId || "personal"]: recommended };

      return [
        goal.id,
        {
          recommended,
          missing,
          requiredMonthly,
          monthsAtCurrent,
          feasible,
          status,
          gap: Math.max(requiredMonthly - recommended, 0),
          contributionByMember,
        },
      ];
    }),
  );
}

function getCategoryAnalytics(expenses, subscriptionsMonthly) {
  const rows = expenseCategories.map((category) => {
    const categoryExpenses = expenses.filter((expense) => expense.category === category.id);
    const planned = categoryExpenses.reduce((sum, expense) => sum + clampNumber(expense.plan), 0);
    const actual = categoryExpenses.reduce((sum, expense) => sum + clampNumber(expense.actual), 0);
    const adjustedPlanned = category.id === "subscriptions" ? planned + subscriptionsMonthly : planned;
    const adjustedActual = category.id === "subscriptions" ? actual + subscriptionsMonthly : actual;
    return {
      ...category,
      planned: adjustedPlanned,
      actual: adjustedActual,
      diff: adjustedActual - adjustedPlanned,
      overloaded: adjustedPlanned > 0 && adjustedActual > adjustedPlanned,
    };
  });

  const visibleRows = rows.filter((row) => row.planned > 0 || row.actual > 0);
  const topCategory = visibleRows
    .slice()
    .sort((a, b) => Math.max(b.actual, b.planned) - Math.max(a.actual, a.planned))[0];

  return {
    rows: visibleRows,
    topCategory,
    overloaded: visibleRows.filter((row) => row.overloaded),
  };
}

function getGoalCapacity(goals, goalBudget) {
  const activeGoals = goals.filter((goal) => goal.analysis?.missing > 0);
  const deadlineLoad = activeGoals.reduce((sum, goal) => sum + (goal.analysis.requiredMonthly || 0), 0);
  const recommendedLoad = activeGoals.reduce((sum, goal) => sum + (goal.analysis.recommended || 0), 0);

  return {
    available: goalBudget,
    deadlineLoad,
    recommendedLoad,
    freeForNewDeadline: Math.max(goalBudget - deadlineLoad, 0),
    overload: Math.max(deadlineLoad - goalBudget, 0),
    pressure: goalBudget > 0 ? deadlineLoad / goalBudget : deadlineLoad > 0 ? Infinity : 0,
  };
}

function getPersonBudgetSummaries({
  members,
  expenses,
  goals,
  subscriptions,
  shares,
  cushionContribution,
  incomeDelta,
  removeSubscriptions,
}) {
  const commonExpenses = expenses.reduce(
    (sum, expense) => sum + (expense.ownerId ? 0 : clampNumber(expense.plan)),
    0,
  );
  const commonSubscriptions = removeSubscriptions
    ? 0
    : subscriptions.reduce(
        (sum, subscription) => sum + (subscription.ownerId ? 0 : getSubscriptionMonthlyAmount(subscription)),
        0,
      );
  const commonRequired = commonExpenses + commonSubscriptions;
  const totalIncome = members.reduce((sum, member) => sum + member.income, 0);

  return members.map((member) => {
    const share = shares[member.id] || 0;
    const incomeBoost =
      incomeDelta > 0 && members.length > 0
        ? Math.round(incomeDelta * (totalIncome > 0 ? member.income / totalIncome : 1 / members.length))
        : 0;
    const income = member.income + incomeBoost;
    const personalExpenses = expenses.reduce(
      (sum, expense) => sum + (expense.ownerId === member.id ? clampNumber(expense.plan) : 0),
      0,
    );
    const personalSubscriptions = removeSubscriptions
      ? 0
      : subscriptions.reduce(
          (sum, subscription) =>
            sum + (subscription.ownerId === member.id ? getSubscriptionMonthlyAmount(subscription) : 0),
          0,
        );
    const commonExpenseShare = Math.round(commonRequired * share);
    const personalGoalContribution = goals.reduce(
      (sum, goal) =>
        sum + (goal.type === "personal" && goal.ownerId === member.id ? goal.analysis?.recommended || 0 : 0),
      0,
    );
    const commonGoalContribution = goals.reduce(
      (sum, goal) => sum + (goal.type === "shared" ? goal.analysis?.contributionByMember?.[member.id] || 0 : 0),
      0,
    );
    const cushionShare = Math.round(cushionContribution * share);
    const required = member.personalRequired + personalExpenses + personalSubscriptions + commonExpenseShare;
    const goalContribution = personalGoalContribution + commonGoalContribution;

    return {
      id: member.id,
      name: member.name,
      color: member.color,
      share,
      income,
      personalRequired: member.personalRequired,
      personalExpenses,
      personalSubscriptions,
      commonExpenseShare,
      commonGoalContribution,
      personalGoalContribution,
      goalContribution,
      cushionContribution: cushionShare,
      required,
      freeBeforeSavings: income - required,
      remaining: income - required - goalContribution - cushionShare,
    };
  });
}

function getNextSubscriptionCharges(subscriptions) {
  return subscriptions
    .filter((subscription) => subscription.active && clampNumber(subscription.amount) > 0)
    .slice()
    .sort((a, b) => a.billDay - b.billDay)
    .slice(0, 4);
}

function getRecommendations(model) {
  const tips = [];

  if (model.income <= 0) {
    tips.push({
      tone: "info",
      title: "Начните с доходов",
      text: "Добавьте участников и их доходы, чтобы рекомендации стали персональными.",
    });
    return tips;
  }

  if (model.expenseRate >= 0.8) {
    tips.push({
      tone: "danger",
      title: "Высокая нагрузка",
      text: `Обязательные расходы занимают ${Math.round(model.expenseRate * 100)}% дохода. Это оставляет мало пространства для целей.`,
    });
  }

  if (model.free > 0) {
    tips.push({
      tone: "success",
      title: "Безопасная сумма на накопления",
      text: `В режиме "${model.mode.label}" на цели и подушку можно направлять около ${model.mode.range} свободного остатка: ${model.format(model.safeAllocation)}.`,
    });
  }

  if (model.cushion.coverageMonths < 1 && model.free > 0) {
    tips.push({
      tone: "warning",
      title: "Сначала подушка",
      text: "Подушка меньше одного месяца обязательных расходов. Рекомендуем временно направлять в нее около 20% свободного остатка.",
    });
  }

  const infeasibleGoals = model.goals.filter((goal) => goal.analysis.requiredMonthly > 0 && !goal.analysis.feasible);
  if (infeasibleGoals.length > 0) {
    tips.push({
      tone: "danger",
      title: "Сроки целей под риском",
      text: `При текущем бюджете ${infeasibleGoals.length} цели не хватает ежемесячного взноса. Увеличьте срок, снизьте сумму или выберите более активный режим.`,
    });
  }

  if (model.goalCapacity?.overload > 0) {
    tips.push({
      tone: "danger",
      title: "Цели перегружают месяц",
      text: `По срокам уже нужно ${model.format(model.goalCapacity.deadlineLoad)} в месяц, а безопасный бюджет целей — ${model.format(model.goalCapacity.available)}.`,
    });
  }

  const highPriorityGoal = model.goals
    .filter((goal) => goal.priority === 3 && goal.analysis.monthsAtCurrent)
    .sort((a, b) => a.analysis.monthsAtCurrent - b.analysis.monthsAtCurrent)[0];
  if (highPriorityGoal) {
    tips.push({
      tone: "info",
      title: "Высокий приоритет",
      text: `Цель "${highPriorityGoal.title || "без названия"}" будет достигнута примерно через ${highPriorityGoal.analysis.monthsAtCurrent} мес. После этого деньги можно перераспределить на остальные цели.`,
    });
  }

  if (model.subscriptions.ratio > 0.06) {
    tips.push({
      tone: "warning",
      title: "Подписки заметны в бюджете",
      text: `Подписки занимают ${Math.round(model.subscriptions.ratio * 100)}% дохода: ${model.format(model.subscriptions.monthly)} в месяц.`,
    });
  }

  if (model.categoryAnalytics.overloaded.length > 0) {
    const category = model.categoryAnalytics.overloaded[0];
    tips.push({
      tone: "warning",
      title: "Есть превышение плана",
      text: `${category.label}: факт выше плана на ${model.format(category.diff)}. Это первая категория для проверки.`,
    });
  }

  if (model.goals.length === 0 && model.free > 0) {
    tips.push({
      tone: "info",
      title: "Добавьте цель",
      text: "Свободный остаток уже есть. Создайте цель, и приложение покажет, куда и сколько откладывать.",
    });
  }

  return tips.slice(0, 6);
}

export function calculateFinancialModel({
  members = [],
  expenses = [],
  goals = [],
  subscriptions = [],
  cushion = {},
  modeKey = defaultMode,
  contributionMode = defaultContributionMode,
  scenario = {},
  format = (value) => String(value),
}) {
  const normalizedMembers = members.map(normalizeMember);
  const normalizedExpenses = expenses.map(normalizeExpense);
  const normalizedGoals = goals.map(normalizeGoal);
  const normalizedSubscriptions = subscriptions.map(normalizeSubscription);
  const mode = accumulationModes[scenario.modeKey || modeKey] || accumulationModes[defaultMode];
  const incomeDelta = clampNumber(scenario.incomeDelta);
  const expenseCut = clampNumber(scenario.expenseCut);

  const baseIncome = normalizedMembers.reduce((sum, member) => sum + member.income, 0);
  const income = baseIncome + incomeDelta;
  const plannedExpenses = normalizedExpenses.reduce((sum, expense) => sum + expense.plan, 0);
  const actualExpenses = normalizedExpenses.reduce((sum, expense) => sum + expense.actual, 0);
  const personalRequired = normalizedMembers.reduce((sum, member) => sum + member.personalRequired, 0);
  const rawSubscriptionsMonthly = normalizedSubscriptions.reduce(
    (sum, subscription) => sum + getSubscriptionMonthlyAmount(subscription),
    0,
  );
  const subscriptionsMonthly = scenario.removeSubscriptions ? 0 : rawSubscriptionsMonthly;
  const requiredBeforeCut = plannedExpenses + personalRequired + subscriptionsMonthly;
  const required = Math.max(0, requiredBeforeCut - expenseCut);
  const free = income - required;
  const safeAllocation = free > 0 ? Math.round(free * mode.rate) : 0;

  const cushionSaved = clampNumber(cushion.saved);
  const cushionTargetMonths = clampNumber(cushion.targetMonths) || 3;
  const cushionTarget = required * cushionTargetMonths;
  const cushionMinimum = required;
  const cushionMissing = Math.max(cushionTarget - cushionSaved, 0);
  const cushionBaseRate = cushionSaved < cushionMinimum ? 0.2 : cushionSaved < cushionTarget ? 0.1 : 0;
  const cushionContribution = Math.min(cushionMissing, Math.round(Math.max(free, 0) * cushionBaseRate), safeAllocation);
  const goalBudget = Math.max(0, safeAllocation - cushionContribution);
  const freeMoney = Math.max(0, free - safeAllocation);
  const deadlineExtraMonths = clampNumber(scenario.deadlineExtraMonths);
  const recommendations = getGoalAllocation(
    normalizedGoals,
    goalBudget,
    normalizedMembers,
    contributionMode,
    deadlineExtraMonths,
  );
  const enrichedGoals = normalizedGoals.map((goal) => ({
    ...goal,
    analysis: recommendations[goal.id],
  }));
  const categoryAnalytics = getCategoryAnalytics(normalizedExpenses, subscriptionsMonthly);
  const contributionShares = getContributionShares(normalizedMembers, contributionMode);
  const goalCapacity = getGoalCapacity(enrichedGoals, goalBudget);
  const personBudgets = getPersonBudgetSummaries({
    members: normalizedMembers,
    expenses: normalizedExpenses,
    goals: enrichedGoals,
    subscriptions: normalizedSubscriptions,
    shares: contributionShares,
    cushionContribution,
    incomeDelta,
    removeSubscriptions: Boolean(scenario.removeSubscriptions),
  });

  const model = {
    members: normalizedMembers,
    expenses: normalizedExpenses,
    goals: enrichedGoals,
    subscriptions: {
      rows: normalizedSubscriptions,
      monthly: subscriptionsMonthly,
      rawMonthly: rawSubscriptionsMonthly,
      yearly: rawSubscriptionsMonthly * 12,
      ratio: income > 0 ? rawSubscriptionsMonthly / income : 0,
      upcoming: getNextSubscriptionCharges(normalizedSubscriptions),
    },
    income,
    baseIncome,
    plannedExpenses,
    actualExpenses,
    personalRequired,
    required,
    free,
    safeAllocation,
    goalBudget,
    goalCapacity,
    cushionContribution,
    freeMoney,
    mode,
    modeKey: scenario.modeKey || modeKey,
    personBudgets,
    contributionShares,
    contributionMode,
    savingsRate: income > 0 ? safeAllocation / income : 0,
    expenseRate: income > 0 ? required / income : 0,
    cushion: {
      saved: cushionSaved,
      targetMonths: cushionTargetMonths,
      target: cushionTarget,
      minimum: cushionMinimum,
      missing: cushionMissing,
      coverageMonths: required > 0 ? cushionSaved / required : 0,
      contribution: cushionContribution,
    },
    categoryAnalytics,
    format,
  };

  model.recommendations = getRecommendations(model);
  return model;
}

export function createMonthlySnapshot(model, goals) {
  const reachedGoals = goals.filter((goal) => clampNumber(goal.target) > 0 && clampNumber(goal.saved) >= clampNumber(goal.target));
  const date = new Date();
  return {
    id: `h-${date.toISOString()}`,
    month: new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(date),
    createdAt: date.toISOString(),
    income: model.income,
    required: model.required,
    free: model.free,
    goalBudget: model.goalBudget,
    cushionContribution: model.cushionContribution,
    actualExpenses: model.actualExpenses + model.subscriptions.rawMonthly,
    reachedGoals: reachedGoals.map((goal) => goal.title || "Цель без названия"),
  };
}
