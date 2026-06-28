import {
  AlertTriangle,
  ArrowDownToLine,
  Banknote,
  BarChart3,
  Bell,
  CalendarClock,
  ClipboardList,
  CreditCard,
  Gauge,
  History,
  LineChart,
  Plus,
  ReceiptText,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  UserPlus,
  Users,
  WalletCards,
} from "lucide-react";
import React from "react";
import { useEffect, useMemo, useState } from "react";
import {
  accumulationModes,
  calculateFinancialModel,
  clampNumber,
  createMonthlySnapshot,
  defaultContributionMode,
  defaultMode,
  displayName,
  expenseCategories,
  getSubscriptionMonthlyAmount,
  makeId,
  priorityOptions,
  storagePrefix,
  subscriptionPeriods,
} from "./financeEngine";

const currency = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
  maximumFractionDigits: 0,
});

const percent = new Intl.NumberFormat("ru-RU", {
  style: "percent",
  maximumFractionDigits: 0,
});

const palette = ["#149f9a", "#e85b55", "#f3a536", "#3f74d7", "#7b61a8", "#4a9f59"];
const emptyMembers = [];
const emptyExpenses = [];
const emptyGoals = [];
const emptySubscriptions = [];
const defaultCushion = { saved: 0, targetMonths: 3 };
const defaultScenario = {
  incomeDelta: 0,
  expenseCut: 0,
  removeSubscriptions: false,
  deadlineExtraMonths: 0,
  modeKey: defaultMode,
};

const overviewPath = "/overview";
const appBasePath = import.meta.env.BASE_URL === "/" ? "" : import.meta.env.BASE_URL.replace(/\/$/, "");

const appRoutes = [
  { path: overviewPath, label: "Обзор", icon: BarChart3 },
  { path: "/people", label: "Люди", icon: Users },
  { path: "/goals", label: "Цели", icon: Target },
  { path: "/plan-fact", label: "План / факт", icon: ClipboardList },
  { path: "/subscriptions", label: "Подписки", icon: CreditCard },
  { path: "/history", label: "История", icon: History },
];

function getCurrentPath() {
  if (typeof window === "undefined") return overviewPath;
  const pathname = appBasePath && window.location.pathname.startsWith(appBasePath)
    ? window.location.pathname.slice(appBasePath.length) || "/"
    : window.location.pathname;
  if (pathname === "/" || pathname === "") return overviewPath;
  if (pathname.startsWith("/people/")) return pathname;
  return appRoutes.some((route) => route.path === pathname) ? pathname : overviewPath;
}

function getBrowserPath(path) {
  return `${appBasePath}${path}`;
}

function getGoalDraftRequired(goalDraft) {
  const missing = Math.max(clampNumber(goalDraft.target) - clampNumber(goalDraft.saved), 0);
  const deadlineMonths = clampNumber(goalDraft.deadlineMonths);
  return deadlineMonths > 0 && missing > 0 ? Math.ceil(missing / deadlineMonths) : 0;
}

function getCategoryLabel(categoryId) {
  return expenseCategories.find((category) => category.id === categoryId)?.label || "Прочее";
}

function getPriorityLabel(priority) {
  return priorityOptions.find((item) => item.value === priority)?.label || "Приоритет";
}

function useStoredState(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : initialValue;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);

  return [value, setValue];
}

function formatMoney(value) {
  return currency.format(Math.round(value || 0)).replace(",00", "");
}

function formatMonthLabel(date = new Date()) {
  const label = new Intl.DateTimeFormat("ru-RU", {
    month: "long",
    year: "numeric",
  }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function NumberField({ value, onChange, ariaLabel, placeholder = "0" }) {
  return (
    <input
      aria-label={ariaLabel}
      inputMode="numeric"
      min="0"
      placeholder={placeholder}
      type="number"
      value={value > 0 ? value : ""}
      onChange={(event) => onChange(event.target.value === "" ? 0 : clampNumber(event.target.value))}
    />
  );
}

function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function App() {
  const [members, setMembers] = useStoredState(`${storagePrefix}-members`, emptyMembers);
  const [expenses, setExpenses] = useStoredState(`${storagePrefix}-expenses`, emptyExpenses);
  const [goals, setGoals] = useStoredState(`${storagePrefix}-goals`, emptyGoals);
  const [subscriptions, setSubscriptions] = useStoredState(`${storagePrefix}-subscriptions`, emptySubscriptions);
  const [cushion, setCushion] = useStoredState(`${storagePrefix}-cushion`, defaultCushion);
  const [modeKey, setModeKey] = useStoredState(`${storagePrefix}-mode`, defaultMode);
  const [contributionMode, setContributionMode] = useStoredState(
    `${storagePrefix}-contribution-mode`,
    defaultContributionMode,
  );
  const [history, setHistory] = useStoredState(`${storagePrefix}-history`, []);
  const [scenario, setScenario] = useStoredState(`${storagePrefix}-scenario`, defaultScenario);
  const [activeGoalFilter, setActiveGoalFilter] = useState("all");
  const [currentPath, setCurrentPath] = useState(getCurrentPath);
  const [goalDraft, setGoalDraft] = useState({ target: 0, saved: 0, deadlineMonths: 0 });
  const [goalNotice, setGoalNotice] = useState(null);
  const monthLabel = useMemo(() => formatMonthLabel(), []);

  useEffect(() => {
    const path = getCurrentPath();
    if (path === overviewPath && window.location.pathname !== getBrowserPath(overviewPath)) {
      window.history.replaceState({}, "", getBrowserPath(overviewPath));
    }

    function handlePopState() {
      setCurrentPath(getCurrentPath());
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const model = useMemo(
    () =>
      calculateFinancialModel({
        members,
        expenses,
        goals,
        subscriptions,
        cushion,
        modeKey,
        contributionMode,
        format: formatMoney,
      }),
    [members, expenses, goals, subscriptions, cushion, modeKey, contributionMode],
  );

  const scenarioModel = useMemo(
    () =>
      calculateFinancialModel({
        members,
        expenses,
        goals,
        subscriptions,
        cushion,
        modeKey,
        contributionMode,
        scenario,
        format: formatMoney,
      }),
    [members, expenses, goals, subscriptions, cushion, modeKey, contributionMode, scenario],
  );

  function addMember() {
    const color = palette[members.length % palette.length];
    setMembers((current) => [
      ...current,
      { id: makeId("m"), name: "", income: 0, personalRequired: 0, commonShare: 0, color },
    ]);
  }

  function updateMember(id, patch) {
    setMembers((current) => current.map((member) => (member.id === id ? { ...member, ...patch } : member)));
  }

  function removeMember(id) {
    const fallbackId = members.find((member) => member.id !== id)?.id || "";
    setMembers((current) => current.filter((member) => member.id !== id));
    setGoals((current) =>
      current.map((goal) => (goal.ownerId === id ? { ...goal, ownerId: fallbackId } : goal)),
    );
    setSubscriptions((current) =>
      current.map((subscription) =>
        subscription.ownerId === id ? { ...subscription, ownerId: fallbackId } : subscription,
      ),
    );
  }

  function addExpense() {
    const category = expenseCategories[0];
    setExpenses((current) => [
      ...current,
      {
        id: makeId("e"),
        title: "",
        category: category.id,
        plan: 0,
        actual: 0,
        ownerId: "",
        color: category.color,
      },
    ]);
  }

  function updateExpense(id, patch) {
    setExpenses((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function removeExpense(id) {
    setExpenses((current) => current.filter((item) => item.id !== id));
  }

  function addGoal(type = "shared", options = {}) {
    const ownerId = members[0]?.id || "";
    const color = palette[(goals.length + 1) % palette.length];
    setGoals((current) => [
      ...current,
      {
        id: makeId("g"),
        title: "",
        type,
        ownerId: type === "personal" ? ownerId : "",
        target: 0,
        saved: 0,
        priority: 2,
        deadlineMonths: 0,
        budgetStatus: options.budgetStatus || "",
        color,
        ...(options.prefill || {}),
      },
    ]);
  }

  function requestAddGoal(type = "shared", prefill = null) {
    const requiredMonthly = prefill ? getGoalDraftRequired(prefill) : 0;
    const freeForNewDeadline = model.goalCapacity.freeForNewDeadline;
    const isOverBudget = requiredMonthly > 0 && requiredMonthly > freeForNewDeadline;

    if (isOverBudget || model.goalCapacity.overload > 0) {
      setGoalNotice({
        type,
        prefill,
        requiredMonthly,
        freeForNewDeadline,
        overload: model.goalCapacity.overload,
      });
      return;
    }

    addGoal(type, { prefill });
    if (prefill) {
      setGoalDraft({ target: 0, saved: 0, deadlineMonths: 0 });
    }
  }

  function confirmOverBudgetGoal() {
    if (!goalNotice) return;
    addGoal(goalNotice.type, { prefill: goalNotice.prefill, budgetStatus: "overBudget" });
    setGoalDraft({ target: 0, saved: 0, deadlineMonths: 0 });
    setGoalNotice(null);
  }

  function updateGoal(id, patch) {
    setGoals((current) => current.map((goal) => (goal.id === id ? { ...goal, ...patch } : goal)));
  }

  function removeGoal(id) {
    setGoals((current) => current.filter((goal) => goal.id !== id));
  }

  function addSubscription() {
    setSubscriptions((current) => [
      ...current,
      {
        id: makeId("s"),
        title: "",
        amount: 0,
        billDay: 1,
        period: "monthly",
        ownerId: members[0]?.id || "",
        active: true,
      },
    ]);
  }

  function updateSubscription(id, patch) {
    setSubscriptions((current) =>
      current.map((subscription) => (subscription.id === id ? { ...subscription, ...patch } : subscription)),
    );
  }

  function removeSubscription(id) {
    setSubscriptions((current) => current.filter((subscription) => subscription.id !== id));
  }

  function saveMonthSnapshot() {
    const snapshot = createMonthlySnapshot(model, goals);
    setHistory((current) => [snapshot, ...current].slice(0, 18));
  }

  function removeHistoryItem(id) {
    setHistory((current) => current.filter((item) => item.id !== id));
  }

  function clearAllData() {
    setMembers(emptyMembers);
    setExpenses(emptyExpenses);
    setGoals(emptyGoals);
    setSubscriptions(emptySubscriptions);
    setCushion(defaultCushion);
    setModeKey(defaultMode);
    setContributionMode(defaultContributionMode);
    setHistory([]);
    setScenario(defaultScenario);
    setActiveGoalFilter("all");
    setGoalDraft({ target: 0, saved: 0, deadlineMonths: 0 });
    setGoalNotice(null);
  }

  const filteredGoals = model.goals.filter((goal) => activeGoalFilter === "all" || goal.type === activeGoalFilter);
  const activeRoute =
    appRoutes.find((route) => currentPath === route.path || (route.path === "/people" && currentPath.startsWith("/people/"))) ||
    appRoutes[0];
  const selectedPersonId = currentPath.startsWith("/people/") ? decodeURIComponent(currentPath.split("/").pop() || "") : "";

  function navigate(path) {
    window.history.pushState({}, "", getBrowserPath(path));
    setCurrentPath(getCurrentPath());
  }

  function renderPage() {
    if (activeRoute.path === "/people") {
      return (
        <PeoplePage
          members={members}
          model={model}
          contributionMode={contributionMode}
          selectedPersonId={selectedPersonId}
          setContributionMode={setContributionMode}
          onAdd={addMember}
          onRemove={removeMember}
          onUpdate={updateMember}
          onOpenPerson={(id) => navigate(`/people/${encodeURIComponent(id)}`)}
        />
      );
    }

    if (activeRoute.path === "/goals") {
      return (
        <GoalsPage
          model={model}
          modeKey={modeKey}
          setModeKey={setModeKey}
          cushion={cushion}
          setCushion={setCushion}
          goals={filteredGoals}
          members={model.members}
          activeGoalFilter={activeGoalFilter}
          setActiveGoalFilter={setActiveGoalFilter}
          contributionMode={contributionMode}
          goalDraft={goalDraft}
          setGoalDraft={setGoalDraft}
          goalNotice={goalNotice}
          setGoalNotice={setGoalNotice}
          onAddGoal={requestAddGoal}
          onConfirmOverBudgetGoal={confirmOverBudgetGoal}
          onRemoveGoal={removeGoal}
          onUpdateGoal={updateGoal}
          scenario={scenario}
          setScenario={setScenario}
          scenarioModel={scenarioModel}
        />
      );
    }

    if (activeRoute.path === "/plan-fact") {
      return (
        <PlanFactPage
          model={model}
          expenses={model.expenses}
          members={model.members}
          onAdd={addExpense}
          onRemove={removeExpense}
          onUpdate={updateExpense}
        />
      );
    }

    if (activeRoute.path === "/subscriptions") {
      return (
        <SubscriptionsPage
          model={model}
          members={model.members}
          onAdd={addSubscription}
          onRemove={removeSubscription}
          onUpdate={updateSubscription}
        />
      );
    }

    if (activeRoute.path === "/history") {
      return <HistoryPage history={history} onSave={saveMonthSnapshot} onRemove={removeHistoryItem} />;
    }

    return (
      <OverviewPage
        model={model}
        members={members}
        monthLabel={monthLabel}
        modeKey={modeKey}
        setModeKey={setModeKey}
        onSaveMonth={saveMonthSnapshot}
        onAddGoal={() => navigate("/goals")}
        onNavigate={navigate}
      />
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Навигация">
        <div className="brand">
          <span className="brand-mark">
            <WalletCards size={22} />
          </span>
          <div>
            <strong>Финансы</strong>
            <span>финансовый помощник</span>
          </div>
        </div>

        <nav className="nav-list" aria-label="Разделы">
          {appRoutes.map((route) => {
            const Icon = route.icon;
            const selected = activeRoute.path === route.path;
            return (
              <button
                className={selected ? "active" : ""}
                key={route.path}
                onClick={() => navigate(route.path)}
                type="button"
              >
                <Icon size={18} /> {route.label}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-summary">
          <span>{monthLabel}</span>
          <strong>{formatMoney(model.free)}</strong>
          <small>свободный остаток</small>
        </div>

        <button className="secondary-action" onClick={clearAllData}>
          <Trash2 size={16} /> Очистить данные
        </button>
      </aside>

      <main className="workspace">{renderPage()}</main>
    </div>
  );
}

function PageHeader({ title, eyebrow, actions }) {
  return (
    <header className="topbar">
      <div>
        <h1>{title}</h1>
        <p>{eyebrow}</p>
      </div>
      {actions && <div className="topbar-actions">{actions}</div>}
    </header>
  );
}

function SummaryCards({ model, membersCount }) {
  return (
    <section className="summary-grid" aria-label="Сводка">
      <StatCard icon={<Banknote size={20} />} label="Доходы" value={formatMoney(model.income)} accent="#149f9a" meta={`${membersCount} чел.`} />
      <StatCard icon={<ReceiptText size={20} />} label="Обязательные" value={formatMoney(model.required)} accent="#e85b55" meta={percent.format(Math.min(model.expenseRate, 1))} />
      <StatCard icon={<ArrowDownToLine size={20} />} label="Свободный остаток" value={formatMoney(model.free)} accent={model.free >= 0 ? "#3f74d7" : "#e85b55"} meta={model.free >= 0 ? "после обязательств" : "дефицит"} />
      <StatCard icon={<Target size={20} />} label="На цели" value={formatMoney(model.goalBudget)} accent="#f3a536" meta={`${Math.round(model.mode.rate * 100)}% остатка`} />
      <StatCard icon={<ShieldCheck size={20} />} label="В подушку" value={formatMoney(model.cushionContribution)} accent="#4a9f59" meta={`${model.cushion.coverageMonths.toFixed(1)} мес.`} />
      <StatCard icon={<CreditCard size={20} />} label="Подписки" value={formatMoney(model.subscriptions.rawMonthly)} accent="#7b61a8" meta={`${formatMoney(model.subscriptions.yearly)} / год`} />
    </section>
  );
}

function OverviewPage({ model, members, monthLabel, modeKey, setModeKey, onSaveMonth, onAddGoal, onNavigate }) {
  return (
    <div className="page-shell">
      <PageHeader
        title="Обзор бюджета"
        eyebrow={monthLabel}
        actions={
          <>
            <button className="soft-button" onClick={onSaveMonth}>
              <CalendarClock size={17} /> Сохранить месяц
            </button>
            <button className="primary-button" onClick={onAddGoal}>
              <Plus size={18} /> Новая цель
            </button>
          </>
        }
      />

      <ModeSelector modeKey={modeKey} onChange={setModeKey} />
      <SummaryCards model={model} membersCount={members.length} />
      <BudgetWarnings model={model} />

      <section className="dashboard-grid overview-layout">
        <div className="main-column">
          <BudgetFlow model={model} />
          <PersonBudgetCards model={model} onOpenPerson={(id) => onNavigate(`/people/${encodeURIComponent(id)}`)} />
        </div>
        <div className="right-column">
          <OverviewGoals model={model} onOpenGoals={() => onNavigate("/goals")} />
          <RecommendationsPanel recommendations={model.recommendations} compact />
          <BudgetHealthPanel model={model} />
        </div>
      </section>
    </div>
  );
}

function PeoplePage({
  members,
  model,
  contributionMode,
  selectedPersonId,
  setContributionMode,
  onAdd,
  onRemove,
  onUpdate,
  onOpenPerson,
}) {
  return (
    <div className="page-shell">
      <PageHeader
        title="Люди"
        eyebrow="Доходы, личные расходы, подписки и справедливые доли общего бюджета"
        actions={
          <button className="primary-button" onClick={onAdd}>
            <UserPlus size={18} /> Добавить человека
          </button>
        }
      />

      <section className="dashboard-grid">
        <div className="main-column">
          <PeoplePanel
            members={members}
            contributionMode={contributionMode}
            onAdd={onAdd}
            onRemove={onRemove}
            onUpdate={onUpdate}
          />
          <PersonBudgetCards model={model} selectedPersonId={selectedPersonId} onOpenPerson={onOpenPerson} />
        </div>
        <div className="right-column">
          <PersonDetailPanel model={model} selectedPersonId={selectedPersonId} />
          <ContributionPanel
            members={model.members}
            contributionMode={contributionMode}
            setContributionMode={setContributionMode}
            onUpdateMember={onUpdate}
            shares={model.contributionShares}
          />
        </div>
      </section>
    </div>
  );
}

function GoalsPage({
  model,
  modeKey,
  setModeKey,
  cushion,
  setCushion,
  goals,
  members,
  activeGoalFilter,
  setActiveGoalFilter,
  contributionMode,
  goalDraft,
  setGoalDraft,
  goalNotice,
  setGoalNotice,
  onAddGoal,
  onConfirmOverBudgetGoal,
  onRemoveGoal,
  onUpdateGoal,
  scenario,
  setScenario,
  scenarioModel,
}) {
  return (
    <div className="page-shell">
      <PageHeader title="Цели" eyebrow="План накоплений с учетом приоритетов, сроков и месячной нагрузки" />
      <ModeSelector modeKey={modeKey} onChange={setModeKey} />

      <section className="dashboard-grid">
        <div className="main-column">
          <GoalCapacityPanel
            goalCapacity={model.goalCapacity}
            goalNotice={goalNotice}
            onConfirm={onConfirmOverBudgetGoal}
            onDismiss={() => setGoalNotice(null)}
            onAggressive={() => setModeKey("aggressive")}
          />
          <GoalDraftPanel
            draft={goalDraft}
            setDraft={setGoalDraft}
            goalCapacity={model.goalCapacity}
            onAddGoal={onAddGoal}
          />
          <GoalList
            goals={goals}
            members={members}
            activeFilter={activeGoalFilter}
            contributionMode={contributionMode}
            onFilter={setActiveGoalFilter}
            onAdd={onAddGoal}
            onRemove={onRemoveGoal}
            onUpdate={onUpdateGoal}
          />
        </div>
        <div className="right-column">
          <CushionPanel cushion={cushion} setCushion={setCushion} model={model} />
          <ScenarioPanel scenario={scenario} setScenario={setScenario} model={model} scenarioModel={scenarioModel} />
        </div>
      </section>
    </div>
  );
}

function PlanFactPage({ model, expenses, members, onAdd, onRemove, onUpdate }) {
  return (
    <div className="page-shell">
      <PageHeader
        title="План / факт"
        eyebrow="Категории расходов, план месяца и реальные траты"
        actions={
          <button className="primary-button" onClick={onAdd}>
            <Plus size={18} /> Добавить расход
          </button>
        }
      />

      <section className="dashboard-grid">
        <div className="main-column">
          <ExpensePanel
            expenses={expenses}
            members={members}
            categoryAnalytics={model.categoryAnalytics}
            onAdd={onAdd}
            onRemove={onRemove}
            onUpdate={onUpdate}
          />
        </div>
        <div className="right-column">
          <BudgetHealthPanel model={model} />
          <BudgetFlow model={model} />
        </div>
      </section>
    </div>
  );
}

function SubscriptionsPage({ model, members, onAdd, onRemove, onUpdate }) {
  return (
    <div className="page-shell">
      <PageHeader
        title="Подписки"
        eyebrow="Регулярные платежи, годовая стоимость и ближайшие списания"
        actions={
          <button className="primary-button" onClick={onAdd}>
            <Plus size={18} /> Добавить подписку
          </button>
        }
      />
      <section className="summary-grid compact-summary" aria-label="Подписки">
        <StatCard icon={<CreditCard size={20} />} label="В месяц" value={formatMoney(model.subscriptions.rawMonthly)} accent="#7b61a8" meta="регулярно" />
        <StatCard icon={<CalendarClock size={20} />} label="В год" value={formatMoney(model.subscriptions.yearly)} accent="#f3a536" meta="если не менять" />
        <StatCard icon={<Gauge size={20} />} label="Доля дохода" value={percent.format(model.subscriptions.ratio)} accent="#3f74d7" meta={model.subscriptions.ratio > 0.06 ? "заметная нагрузка" : "умеренно"} />
      </section>
      <SubscriptionsPanel
        subscriptions={model.subscriptions.rows}
        members={members}
        totals={model.subscriptions}
        onAdd={onAdd}
        onRemove={onRemove}
        onUpdate={onUpdate}
      />
    </div>
  );
}

function HistoryPage({ history, onSave, onRemove }) {
  return (
    <div className="page-shell">
      <PageHeader
        title="История"
        eyebrow="Срезы месяцев и динамика накоплений"
        actions={
          <button className="primary-button" onClick={onSave}>
            <CalendarClock size={18} /> Сохранить месяц
          </button>
        }
      />
      <HistoryPanel history={history} onSave={onSave} onRemove={onRemove} />
    </div>
  );
}

function BudgetWarnings({ model }) {
  if (model.free >= 0 && model.goalCapacity.overload <= 0) return null;

  return (
    <section className="warning-stack" aria-live="polite">
      {model.free < 0 && (
        <div className="warning-strip" role="status">
          <AlertTriangle size={18} />
          <span>Обязательные расходы выше доходов на {formatMoney(Math.abs(model.free))}. Рекомендации по целям остановлены до устранения дефицита.</span>
        </div>
      )}
      {model.goalCapacity.overload > 0 && (
        <div className="warning-strip" role="status">
          <AlertTriangle size={18} />
          <span>Цели требуют на {formatMoney(model.goalCapacity.overload)} в месяц больше безопасного бюджета. Увеличьте срок или смените режим накопления.</span>
        </div>
      )}
    </section>
  );
}

function PersonBudgetCards({ model, selectedPersonId = "", onOpenPerson }) {
  return (
    <section className="panel person-budget-panel">
      <div className="panel-header">
        <div>
          <h2>Личные бюджеты</h2>
          <span>Доход, личные траты, доля общих расходов и остаток каждого участника</span>
        </div>
        <Users size={21} />
      </div>

      {model.personBudgets.length === 0 ? (
        <EmptyState
          icon={<Users size={20} />}
          title="Людей пока нет"
          text="Добавьте участников в разделе «Люди», чтобы увидеть персональные остатки."
        />
      ) : (
        <div className="person-budget-grid">
          {model.personBudgets.map((person) => (
            <article className={selectedPersonId === person.id ? "person-budget-card selected" : "person-budget-card"} key={person.id}>
              <div className="person-budget-top">
                <span className="avatar-dot" style={{ background: person.color }} />
                <strong>{displayName(person)}</strong>
                <small>{percent.format(person.share)} общего бюджета</small>
              </div>
              <div className="person-budget-metrics">
                <span>Доход <strong>{formatMoney(person.income)}</strong></span>
                <span>Обязательные <strong>{formatMoney(person.required)}</strong></span>
                <span>Цели <strong>{formatMoney(person.goalContribution)}</strong></span>
                <span>Остаток <strong className={person.remaining >= 0 ? "success-text" : "danger-text"}>{formatMoney(person.remaining)}</strong></span>
              </div>
              <div className="person-budget-detail">
                <span>Личные расходы: {formatMoney(person.personalRequired + person.personalExpenses + person.personalSubscriptions)}</span>
                <span>Доля общих расходов: {formatMoney(person.commonExpenseShare)}</span>
                <span>Общие цели: {formatMoney(person.commonGoalContribution)}</span>
                <span>Личные цели: {formatMoney(person.personalGoalContribution)}</span>
              </div>
              {onOpenPerson && (
                <button className="soft-button compact-action" onClick={() => onOpenPerson(person.id)}>
                  Открыть
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function PersonDetailPanel({ model, selectedPersonId }) {
  const person = model.personBudgets.find((item) => item.id === selectedPersonId) || model.personBudgets[0];
  const member = model.members.find((item) => item.id === person?.id);

  if (!person || !member) {
    return (
      <section className="panel person-detail-panel">
        <EmptyState
          icon={<Users size={20} />}
          title="Выберите человека"
          text="Откройте карточку участника, чтобы увидеть доход, расходы, цели и остаток."
        />
      </section>
    );
  }

  const expenseRows = getPersonExpenseRows(model, person);
  const goalRows = getPersonGoalRows(model, person);

  return (
    <section className="panel person-detail-panel" aria-label={`Подробный бюджет: ${displayName(member)}`}>
      <div className="person-detail-hero">
        <div>
          <span className="avatar-dot" style={{ background: person.color }} />
          <h2>{displayName(member)}</h2>
          <p>{percent.format(person.share)} общего бюджета</p>
        </div>
        <strong className={person.remaining >= 0 ? "success-text" : "danger-text"}>
          {formatMoney(person.remaining)}
          <span>остаётся после целей и подушки</span>
        </strong>
      </div>

      <div className="person-detail-metrics">
        <div>
          <span>Доход</span>
          <strong>{formatMoney(person.income)}</strong>
        </div>
        <div>
          <span>Обязательные</span>
          <strong>{formatMoney(person.required)}</strong>
        </div>
        <div>
          <span>На цели</span>
          <strong>{formatMoney(person.goalContribution)}</strong>
        </div>
        <div>
          <span>До накоплений</span>
          <strong>{formatMoney(person.freeBeforeSavings)}</strong>
        </div>
      </div>

      <div className="detail-section">
        <div className="detail-section-title">
          <h3>Куда тратит</h3>
          <span>{formatMoney(person.required)} обязательных расходов</span>
        </div>
        {expenseRows.length === 0 ? (
          <p className="inline-empty">Расходов пока нет.</p>
        ) : (
          <div className="detail-row-list">
            {expenseRows.map((row) => (
              <div className="detail-row" key={row.id}>
                <span className="legend-dot" style={{ background: row.color }} />
                <div>
                  <strong>{row.title}</strong>
                  <small>{row.meta}</small>
                </div>
                <b>{formatMoney(row.amount)}</b>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="detail-section">
        <div className="detail-section-title">
          <h3>Цели</h3>
          <span>{formatMoney(person.goalContribution)} в месяц</span>
        </div>
        {goalRows.length === 0 ? (
          <p className="inline-empty">Участнику пока не выделены взносы на цели.</p>
        ) : (
          <div className="detail-row-list">
            {goalRows.map((goal) => (
              <div className="detail-row goal-detail-row" key={goal.id}>
                <span className="legend-dot" style={{ background: goal.color }} />
                <div>
                  <strong>{goal.title}</strong>
                  <small>{goal.meta}</small>
                </div>
                <b>{formatMoney(goal.amount)} / мес.</b>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="person-balance-formula">
        <span>Доход</span>
        <strong>{formatMoney(person.income)}</strong>
        <span>− обязательные</span>
        <strong>{formatMoney(person.required)}</strong>
        <span>− цели</span>
        <strong>{formatMoney(person.goalContribution)}</strong>
        <span>− подушка</span>
        <strong>{formatMoney(person.cushionContribution)}</strong>
        <span>= остаток</span>
        <strong className={person.remaining >= 0 ? "success-text" : "danger-text"}>{formatMoney(person.remaining)}</strong>
      </div>
    </section>
  );
}

function getPersonExpenseRows(model, person) {
  const rows = [];

  if (person.personalRequired > 0) {
    rows.push({
      id: "personal-required",
      title: "Личные обязательные расходы",
      meta: "из карточки человека",
      amount: person.personalRequired,
      color: "#68747d",
    });
  }

  model.expenses
    .filter((expense) => expense.ownerId === person.id && expense.plan > 0)
    .forEach((expense) => {
      rows.push({
        id: `expense-${expense.id}`,
        title: expense.title || getCategoryLabel(expense.category),
        meta: getCategoryLabel(expense.category),
        amount: expense.plan,
        color: expense.color,
      });
    });

  model.subscriptions.rows
    .filter((subscription) => subscription.ownerId === person.id && getSubscriptionMonthlyAmount(subscription) > 0)
    .forEach((subscription) => {
      rows.push({
        id: `subscription-${subscription.id}`,
        title: subscription.title || "Подписка",
        meta: "личная подписка",
        amount: getSubscriptionMonthlyAmount(subscription),
        color: "#7b61a8",
      });
    });

  model.expenses
    .filter((expense) => !expense.ownerId && expense.plan > 0)
    .forEach((expense) => {
      rows.push({
        id: `common-expense-${expense.id}`,
        title: expense.title || getCategoryLabel(expense.category),
        meta: `общий расход, доля ${percent.format(person.share)}`,
        amount: Math.round(expense.plan * person.share),
        color: expense.color,
      });
    });

  model.subscriptions.rows
    .filter((subscription) => !subscription.ownerId && getSubscriptionMonthlyAmount(subscription) > 0)
    .forEach((subscription) => {
      rows.push({
        id: `common-subscription-${subscription.id}`,
        title: subscription.title || "Общая подписка",
        meta: `общая подписка, доля ${percent.format(person.share)}`,
        amount: Math.round(getSubscriptionMonthlyAmount(subscription) * person.share),
        color: "#7b61a8",
      });
    });

  return rows.filter((row) => row.amount > 0);
}

function getPersonGoalRows(model, person) {
  return model.goals
    .flatMap((goal) => {
      if (goal.analysis?.missing <= 0) return [];

      if (goal.type === "personal" && goal.ownerId === person.id) {
        return [
          {
            id: `personal-goal-${goal.id}`,
            title: goal.title || "Личная цель",
            meta: `личная · ${getPriorityLabel(goal.priority)} · осталось ${formatMoney(goal.analysis.missing)}`,
            amount: goal.analysis.recommended || 0,
            color: goal.color,
          },
        ];
      }

      if (goal.type === "shared") {
        const amount = goal.analysis?.contributionByMember?.[person.id] || 0;
        if (amount <= 0) return [];
        return [
          {
            id: `shared-goal-${goal.id}`,
            title: goal.title || "Общая цель",
            meta: `общая · ${getPriorityLabel(goal.priority)} · всего ${formatMoney(goal.analysis.recommended)} / мес.`,
            amount,
            color: goal.color,
          },
        ];
      }

      return [];
    })
    .filter((goal) => goal.amount > 0);
}

function OverviewGoals({ model, onOpenGoals }) {
  const activeGoals = model.goals
    .filter((goal) => goal.analysis?.missing > 0)
    .slice()
    .sort((a, b) => b.priority - a.priority || b.analysis.recommended - a.analysis.recommended)
    .slice(0, 4);

  return (
    <section className="panel compact-goals-panel">
      <div className="panel-header">
        <div>
          <h2>Активные цели</h2>
          <span>Короткий план ежемесячных отчислений</span>
        </div>
        <button className="icon-button" onClick={onOpenGoals} aria-label="Открыть цели" title="Открыть цели">
          <Target size={18} />
        </button>
      </div>

      {activeGoals.length === 0 ? (
        <EmptyState
          icon={<Target size={20} />}
          title="Нет активных целей"
          text="Создайте цель в разделе «Цели», и здесь появится короткий план."
        />
      ) : (
        <div className="compact-goals-list">
          {activeGoals.map((goal) => (
            <article key={goal.id}>
              <span className="goal-color" style={{ background: goal.color }} />
              <div>
                <strong>{goal.title || "Цель без названия"}</strong>
                <small>{goal.type === "shared" ? "Общая" : "Личная"} · {priorityOptions.find((item) => item.value === goal.priority)?.label}</small>
              </div>
              <b>{formatMoney(goal.analysis.recommended)} / мес.</b>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function BudgetHealthPanel({ model }) {
  const topCategory = model.categoryAnalytics.topCategory;
  const overloaded = model.categoryAnalytics.overloaded[0];

  return (
    <section className="panel budget-health-panel">
      <div className="panel-header">
        <div>
          <h2>Аналитика</h2>
          <span>Где бюджет чувствует нагрузку</span>
        </div>
        <BarChart3 size={21} />
      </div>
      <div className="health-list">
        <div>
          <span>Самая крупная категория</span>
          <strong>{topCategory ? `${topCategory.label} · ${formatMoney(Math.max(topCategory.actual, topCategory.planned))}` : "пока нет расходов"}</strong>
        </div>
        <div>
          <span>Превышение плана</span>
          <strong className={overloaded ? "danger-text" : "success-text"}>
            {overloaded ? `${overloaded.label} на ${formatMoney(overloaded.diff)}` : "нет превышений"}
          </strong>
        </div>
        <div>
          <span>Нагрузка подписок</span>
          <strong>{percent.format(model.subscriptions.ratio)} дохода</strong>
        </div>
        <div>
          <span>Свободные деньги месяца</span>
          <strong>{formatMoney(model.freeMoney)}</strong>
        </div>
      </div>
    </section>
  );
}

function GoalCapacityPanel({ goalCapacity, goalNotice, onConfirm, onDismiss, onAggressive }) {
  return (
    <section className="panel goal-capacity-panel">
      <div className="panel-header">
        <div>
          <h2>Месячная нагрузка целей</h2>
          <span>Проверка, хватит ли бюджета на текущие сроки</span>
        </div>
        <Gauge size={21} />
      </div>
      <div className="planner-metrics four">
        <div>
          <span>Безопасно на цели</span>
          <strong>{formatMoney(goalCapacity.available)}</strong>
        </div>
        <div>
          <span>Нужно по срокам</span>
          <strong>{formatMoney(goalCapacity.deadlineLoad)}</strong>
        </div>
        <div>
          <span>Свободно для новой цели</span>
          <strong>{formatMoney(goalCapacity.freeForNewDeadline)}</strong>
        </div>
        <div>
          <span>Перегрузка</span>
          <strong className={goalCapacity.overload > 0 ? "danger-text" : "success-text"}>{formatMoney(goalCapacity.overload)}</strong>
        </div>
      </div>
      {goalNotice && (
        <div className="goal-notice">
          <AlertTriangle size={18} />
          <div>
            <strong>Новая цель перегружает месячный план</strong>
            <p>
              Для нее нужно {formatMoney(goalNotice.requiredMonthly)} в месяц, а свободно под новые сроки сейчас {formatMoney(goalNotice.freeForNewDeadline)}.
            </p>
          </div>
          <div className="notice-actions">
            <button className="soft-button" onClick={onAggressive}>Агрессивный режим</button>
            <button className="soft-button" onClick={onConfirm}>Добавить с риском</button>
            <button className="ghost-icon" onClick={onDismiss} aria-label="Скрыть предупреждение" title="Скрыть">
              <Trash2 size={15} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function GoalDraftPanel({ draft, setDraft, goalCapacity, onAddGoal }) {
  const requiredMonthly = getGoalDraftRequired(draft);
  const enoughBudget = requiredMonthly === 0 || requiredMonthly <= goalCapacity.freeForNewDeadline;

  return (
    <section className="panel goal-draft-panel">
      <div className="panel-header">
        <div>
          <h2>Проверить новую цель</h2>
          <span>Введите сумму и срок, чтобы увидеть месячную нагрузку до добавления</span>
        </div>
        <Target size={21} />
      </div>
      <div className="goal-draft-grid">
        <Field label="Уже накоплено">
          <NumberField ariaLabel="Уже накоплено для новой цели" value={draft.saved} onChange={(saved) => setDraft((current) => ({ ...current, saved }))} />
        </Field>
        <Field label="Сумма цели">
          <NumberField ariaLabel="Сумма новой цели" value={draft.target} onChange={(target) => setDraft((current) => ({ ...current, target }))} />
        </Field>
        <Field label="Срок, мес.">
          <NumberField ariaLabel="Срок новой цели" value={draft.deadlineMonths} onChange={(deadlineMonths) => setDraft((current) => ({ ...current, deadlineMonths }))} />
        </Field>
        <div className={enoughBudget ? "draft-result success" : "draft-result danger"}>
          <span>Нужно в месяц</span>
          <strong>{requiredMonthly ? formatMoney(requiredMonthly) : "укажите срок"}</strong>
        </div>
      </div>
      <div className="draft-actions">
        <button className="soft-button" onClick={() => onAddGoal("shared", draft)}>
          <Users size={16} /> Общая цель
        </button>
        <button className="soft-button" onClick={() => onAddGoal("personal", draft)}>
          <Target size={16} /> Личная цель
        </button>
      </div>
    </section>
  );
}

function StatCard({ icon, label, value, meta, accent }) {
  return (
    <article className="stat-card" style={{ "--accent": accent }}>
      <div className="stat-icon">{icon}</div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{meta}</small>
      </div>
    </article>
  );
}

function EmptyState({ icon, title, text, actionLabel, onAction, compact = false }) {
  return (
    <div className={compact ? "empty-state compact" : "empty-state"}>
      <span className="empty-icon">{icon}</span>
      <strong>{title}</strong>
      <p>{text}</p>
      {actionLabel && (
        <button className="soft-button" onClick={onAction}>
          <Plus size={16} /> {actionLabel}
        </button>
      )}
    </div>
  );
}

function ModeSelector({ modeKey, onChange }) {
  return (
    <section className="mode-strip" aria-label="Режим накопления">
      {Object.entries(accumulationModes).map(([key, mode]) => (
        <button key={key} className={modeKey === key ? "selected" : ""} onClick={() => onChange(key)}>
          <strong>{mode.label}</strong>
          <span>{mode.range} остатка</span>
        </button>
      ))}
    </section>
  );
}

function PeoplePanel({ members, contributionMode, onAdd, onRemove, onUpdate }) {
  return (
    <section className="panel people-editor" id="people">
      <div className="section-title">
        <span>Люди</span>
        <button className="icon-button" onClick={onAdd} aria-label="Добавить человека" title="Добавить">
          <UserPlus size={17} />
        </button>
      </div>

      <div className="member-stack">
        {members.length === 0 ? (
          <EmptyState
            compact
            icon={<Users size={18} />}
            title="Добавьте людей"
            text="Укажите участников, доход и личные обязательные расходы."
            actionLabel="Добавить"
            onAction={onAdd}
          />
        ) : (
          members.map((member) => (
            <article className="member-card expanded" key={member.id}>
              <span className="avatar-dot" style={{ background: member.color }} />
              <div className="member-fields expanded">
                <input
                  aria-label="Имя"
                  className="plain-input"
                  placeholder="Имя"
                  value={member.name}
                  onChange={(event) => onUpdate(member.id, { name: event.target.value })}
                />
                <NumberField
                  ariaLabel="Доход"
                  placeholder="Доход"
                  value={member.income}
                  onChange={(income) => onUpdate(member.id, { income })}
                />
                <NumberField
                  ariaLabel="Личные обязательные расходы"
                  placeholder="Личные расходы"
                  value={member.personalRequired}
                  onChange={(personalRequired) => onUpdate(member.id, { personalRequired })}
                />
                {contributionMode === "manual" && (
                  <NumberField
                    ariaLabel="Ручная доля общего бюджета"
                    placeholder="Доля"
                    value={member.commonShare}
                    onChange={(commonShare) => onUpdate(member.id, { commonShare })}
                  />
                )}
              </div>
              <button className="ghost-icon" onClick={() => onRemove(member.id)} aria-label="Удалить человека" title="Удалить">
                <Trash2 size={15} />
              </button>
            </article>
          ))
        )}
      </div>
    </section>
  );
}

function BudgetFlow({ model }) {
  const safeIncome = Math.max(model.income, 1);
  const requiredWidth = Math.min((model.required / safeIncome) * 100, 100);
  const goalWidth = Math.min((model.goalBudget / safeIncome) * 100, Math.max(100 - requiredWidth, 0));
  const cushionWidth = Math.min((model.cushionContribution / safeIncome) * 100, Math.max(100 - requiredWidth - goalWidth, 0));
  const freeWidth = Math.max(100 - requiredWidth - goalWidth - cushionWidth, 0);

  return (
    <section className="panel flow-panel">
      <div className="panel-header">
        <div>
          <h2>Куда уходят деньги</h2>
          <span>Обязательства, цели, подушка и свободные деньги</span>
        </div>
        <LineChart size={21} />
      </div>

      <div className="flow-track" aria-label="Распределение дохода">
        <span className="flow-segment required" style={{ width: `${requiredWidth}%` }}>Расходы</span>
        <span className="flow-segment goals" style={{ width: `${goalWidth}%` }}>Цели</span>
        <span className="flow-segment cushion" style={{ width: `${cushionWidth}%` }}>Подушка</span>
        <span className="flow-segment reserve" style={{ width: `${freeWidth}%` }}>Свободно</span>
      </div>

      <div className="chart-row">
        <ExpenseDonut rows={model.categoryAnalytics.rows} total={model.required} />
        <div className="flow-legend">
          <LegendRow color="#e85b55" label="Обязательные расходы" value={formatMoney(model.required)} />
          <LegendRow color="#f3a536" label={`Цели: ${model.mode.label.toLowerCase()} режим`} value={formatMoney(model.goalBudget)} />
          <LegendRow color="#4a9f59" label="Финансовая подушка" value={formatMoney(model.cushionContribution)} />
          <LegendRow color="#3f74d7" label="Свободные деньги месяца" value={formatMoney(model.freeMoney)} />
        </div>
      </div>
    </section>
  );
}

function ExpenseDonut({ rows, total }) {
  const radius = 61;
  const stroke = 18;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 160 160" className="donut" role="img" aria-label="Диаграмма расходов по категориям">
        <circle className="donut-base" cx="80" cy="80" r={radius} fill="none" strokeWidth={stroke} />
        {rows.map((row) => {
          const amount = Math.max(row.planned, row.actual);
          const share = total > 0 ? amount / total : 0;
          const dash = circumference * share;
          const segment = (
            <circle
              key={row.id}
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={row.color}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              strokeLinecap="round"
              strokeWidth={stroke}
              transform="rotate(-90 80 80)"
            />
          );
          offset += dash;
          return segment;
        })}
      </svg>
      <div className="donut-center">
        <span>Расходы</span>
        <strong>{formatMoney(total)}</strong>
      </div>
    </div>
  );
}

function LegendRow({ color, label, value }) {
  return (
    <div className="legend-row">
      <span className="legend-dot" style={{ background: color }} />
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ExpensePanel({ expenses, members, categoryAnalytics, onAdd, onRemove, onUpdate }) {
  return (
    <section className="panel expense-panel" id="plan-fact">
      <div className="panel-header">
        <div>
          <h2>План / факт по расходам</h2>
          <span>Плановые суммы участвуют в бюджете, факт показывает отклонения</span>
        </div>
        <button className="icon-button" onClick={onAdd} aria-label="Добавить расход" title="Добавить">
          <Plus size={18} />
        </button>
      </div>

      <div className="expense-table advanced">
        {expenses.length === 0 ? (
          <EmptyState
            icon={<ReceiptText size={20} />}
            title="Добавьте категории расходов"
            text="Жилье, еда, транспорт, связь, кредиты, подписки, здоровье, одежда и другие категории."
            actionLabel="Добавить расход"
            onAction={onAdd}
          />
        ) : (
          expenses.map((expense) => {
            const diff = expense.actual - expense.plan;
            return (
              <div className="expense-row advanced" key={expense.id}>
                <select
                  aria-label="Категория расхода"
                  value={expense.category}
                  onChange={(event) => {
                    const category = expenseCategories.find((item) => item.id === event.target.value);
                    onUpdate(expense.id, { category: event.target.value, color: category?.color || expense.color });
                  }}
                >
                  {expenseCategories.map((category) => (
                    <option value={category.id} key={category.id}>{category.label}</option>
                  ))}
                </select>
                <input
                  aria-label="Название расхода"
                  className="plain-input"
                  placeholder="Название"
                  value={expense.title}
                  onChange={(event) => onUpdate(expense.id, { title: event.target.value })}
                />
                <NumberField ariaLabel="План расхода" placeholder="План" value={expense.plan} onChange={(plan) => onUpdate(expense.id, { plan })} />
                <NumberField ariaLabel="Факт расхода" placeholder="Факт" value={expense.actual} onChange={(actual) => onUpdate(expense.id, { actual })} />
                <select aria-label="Участник расхода" value={expense.ownerId || ""} onChange={(event) => onUpdate(expense.id, { ownerId: event.target.value })}>
                  <option value="">Общий</option>
                  {members.map((member) => (
                    <option value={member.id} key={member.id}>{displayName(member)}</option>
                  ))}
                </select>
                <div className={diff > 0 ? "diff-pill danger" : diff < 0 ? "diff-pill success" : "diff-pill"}>
                  {diff === 0 ? "0 ₽" : diff > 0 ? `+${formatMoney(diff)}` : `-${formatMoney(Math.abs(diff))}`}
                </div>
                <button className="ghost-icon" onClick={() => onRemove(expense.id)} aria-label="Удалить расход" title="Удалить">
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {categoryAnalytics.rows.length > 0 && (
        <div className="analytics-list">
          {categoryAnalytics.rows.map((row) => (
            <div className="analytics-row" key={row.id}>
              <span className="legend-dot" style={{ background: row.color }} />
              <span>{row.label}</span>
              <strong>{formatMoney(Math.max(row.actual, row.planned))}</strong>
              <small className={row.diff > 0 ? "danger-text" : "success-text"}>
                {row.diff > 0 ? `Превышение ${formatMoney(row.diff)}` : row.diff < 0 ? `Экономия ${formatMoney(Math.abs(row.diff))}` : "По плану"}
              </small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function SubscriptionsPanel({ subscriptions, members, totals, onAdd, onRemove, onUpdate }) {
  return (
    <section className="panel" id="subscriptions">
      <div className="panel-header">
        <div>
          <h2>Подписки и регулярные платежи</h2>
          <span>{formatMoney(totals.rawMonthly)} в месяц или {formatMoney(totals.yearly)} в год</span>
        </div>
        <button className="icon-button" onClick={onAdd} aria-label="Добавить подписку" title="Добавить">
          <Plus size={18} />
        </button>
      </div>

      <div className="subscription-grid">
        {subscriptions.length === 0 ? (
          <EmptyState
            icon={<CreditCard size={20} />}
            title="Подписок пока нет"
            text="Добавьте регулярные платежи, чтобы видеть годовую стоимость и ближайшие списания."
            actionLabel="Добавить подписку"
            onAction={onAdd}
          />
        ) : (
          subscriptions.map((subscription) => (
            <article className="subscription-row" key={subscription.id}>
              <input
                aria-label="Название подписки"
                className="plain-input"
                placeholder="Название"
                value={subscription.title}
                onChange={(event) => onUpdate(subscription.id, { title: event.target.value })}
              />
              <NumberField ariaLabel="Сумма подписки" placeholder="Сумма" value={subscription.amount} onChange={(amount) => onUpdate(subscription.id, { amount })} />
              <NumberField ariaLabel="День списания" placeholder="День" value={subscription.billDay} onChange={(billDay) => onUpdate(subscription.id, { billDay: Math.min(Math.max(billDay, 1), 31) })} />
              <select aria-label="Периодичность" value={subscription.period} onChange={(event) => onUpdate(subscription.id, { period: event.target.value })}>
                {subscriptionPeriods.map((period) => (
                  <option value={period.id} key={period.id}>{period.label}</option>
                ))}
              </select>
              <select aria-label="Участник подписки" value={subscription.ownerId || ""} onChange={(event) => onUpdate(subscription.id, { ownerId: event.target.value })}>
                <option value="">Общая</option>
                {members.map((member) => (
                  <option value={member.id} key={member.id}>{displayName(member)}</option>
                ))}
              </select>
              <span className="monthly-chip">{formatMoney(getSubscriptionMonthlyAmount(subscription))} / мес.</span>
              <button className="ghost-icon" onClick={() => onRemove(subscription.id)} aria-label="Удалить подписку" title="Удалить">
                <Trash2 size={15} />
              </button>
            </article>
          ))
        )}
      </div>

      {totals.upcoming.length > 0 && (
        <div className="upcoming-list">
          <strong>Ближайшие списания</strong>
          {totals.upcoming.map((subscription) => (
            <span key={subscription.id}>
              <Bell size={14} /> {subscription.billDay} число: {subscription.title || "Подписка"} · {formatMoney(subscription.amount)}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function CushionPanel({ cushion, setCushion, model }) {
  const coverage = model.cushion.coverageMonths;
  return (
    <section className="panel cushion-panel">
      <div className="panel-header">
        <div>
          <h2>Финансовая подушка</h2>
          <span>Цель: {model.cushion.targetMonths} мес. обязательных расходов</span>
        </div>
        <ShieldCheck size={21} />
      </div>

      <div className="progress-bar large" aria-label="Прогресс подушки">
        <span style={{ width: `${Math.min((model.cushion.saved / Math.max(model.cushion.target, 1)) * 100, 100)}%` }} />
      </div>
      <div className="planner-metrics">
        <div>
          <span>Накоплено</span>
          <strong>{formatMoney(model.cushion.saved)}</strong>
        </div>
        <div>
          <span>Осталось</span>
          <strong>{formatMoney(model.cushion.missing)}</strong>
        </div>
        <div>
          <span>Хватит на</span>
          <strong>{coverage.toFixed(1)} мес.</strong>
        </div>
        <div>
          <span>Рекомендация</span>
          <strong>{formatMoney(model.cushion.contribution)} / мес.</strong>
        </div>
      </div>

      <div className="goal-values">
        <Field label="Уже накоплено">
          <NumberField value={cushion.saved || 0} onChange={(saved) => setCushion((current) => ({ ...current, saved }))} ariaLabel="Уже накоплено в подушке" />
        </Field>
        <Field label="Цель, месяцев">
          <NumberField value={cushion.targetMonths || 3} onChange={(targetMonths) => setCushion((current) => ({ ...current, targetMonths: targetMonths || 3 }))} ariaLabel="Цель подушки в месяцах" />
        </Field>
      </div>
    </section>
  );
}

function RecommendationsPanel({ recommendations }) {
  return (
    <section className="panel recommendations-panel">
      <div className="panel-header">
        <div>
          <h2>Рекомендации</h2>
          <span>Почему приложение предлагает именно такой план</span>
        </div>
        <Sparkles size={21} />
      </div>
      <div className="tips-list">
        {recommendations.map((tip) => (
          <article className={`tip ${tip.tone}`} key={`${tip.title}-${tip.text}`}>
            <strong>{tip.title}</strong>
            <p>{tip.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function ContributionPanel({ members, contributionMode, setContributionMode, onUpdateMember, shares }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Общий бюджет</h2>
          <span>Как делить взносы в общие цели</span>
        </div>
        <Users size={21} />
      </div>
      <div className="segmented compact" role="tablist" aria-label="Способ распределения">
        <button className={contributionMode === "equal" ? "selected" : ""} onClick={() => setContributionMode("equal")}>Поровну</button>
        <button className={contributionMode === "income" ? "selected" : ""} onClick={() => setContributionMode("income")}>По доходу</button>
        <button className={contributionMode === "manual" ? "selected" : ""} onClick={() => setContributionMode("manual")}>Вручную</button>
      </div>
      <div className="income-split">
        {members.length === 0 ? (
          <p className="inline-empty">Доли появятся после добавления людей.</p>
        ) : (
          members.map((member) => (
            <div className="income-row" key={member.id}>
              <span className="avatar-dot" style={{ background: member.color }} />
              <span>{displayName(member)}</span>
              {contributionMode === "manual" ? (
                <NumberField
                  ariaLabel="Ручная доля участника"
                  value={member.commonShare}
                  placeholder="Доля"
                  onChange={(commonShare) => onUpdateMember(member.id, { commonShare })}
                />
              ) : (
                <strong>{percent.format(shares[member.id] || 0)}</strong>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function GoalList({ goals, members, activeFilter, contributionMode, onFilter, onAdd, onRemove, onUpdate }) {
  return (
    <section className="panel goals-panel" id="goals">
      <div className="panel-header">
        <div>
          <h2>Цели</h2>
          <span>Приоритет, срок и прогноз накопления</span>
        </div>
        <div className="add-split">
          <button className="icon-button" onClick={() => onAdd("shared")} aria-label="Добавить общую цель" title="Общая цель">
            <Users size={17} />
          </button>
          <button className="icon-button" onClick={() => onAdd("personal")} aria-label="Добавить личную цель" title="Личная цель">
            <Target size={17} />
          </button>
        </div>
      </div>

      <div className="segmented" role="tablist" aria-label="Фильтр целей">
        <button className={activeFilter === "all" ? "selected" : ""} onClick={() => onFilter("all")}>Все</button>
        <button className={activeFilter === "shared" ? "selected" : ""} onClick={() => onFilter("shared")}>Общие</button>
        <button className={activeFilter === "personal" ? "selected" : ""} onClick={() => onFilter("personal")}>Личные</button>
      </div>

      <div className="goal-stack">
        {goals.length === 0 ? (
          <EmptyState
            icon={<Target size={20} />}
            title="Целей пока нет"
            text="Создайте цель, укажите сумму, приоритет и срок в месяцах."
            actionLabel={activeFilter === "personal" ? "Добавить личную" : "Добавить общую"}
            onAction={() => onAdd(activeFilter === "personal" ? "personal" : "shared")}
          />
        ) : (
          goals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              members={members}
              contributionMode={contributionMode}
              onRemove={() => onRemove(goal.id)}
              onUpdate={(patch) => onUpdate(goal.id, patch)}
            />
          ))
        )}
      </div>
    </section>
  );
}

function GoalCard({ goal, members, contributionMode, onRemove, onUpdate }) {
  const owner = members.find((member) => member.id === goal.ownerId);
  const progress = goal.target > 0 ? Math.min(goal.saved / goal.target, 1) : 0;
  const analysis = goal.analysis || {};
  const ownerLabel = goal.type === "shared" ? "Общая цель" : displayName(owner, "Не выбран владелец");
  const statusTone =
    goal.budgetStatus === "overBudget" || analysis.status === "over-budget"
      ? "danger"
      : analysis.status === "risk"
        ? "warning"
        : "success";
  const statusLabel =
    goal.budgetStatus === "overBudget"
      ? "Добавлена с риском: цель перегружает месячный план"
      : analysis.status === "achieved"
        ? "Цель достигнута"
        : analysis.status === "no-deadline"
          ? "Укажите срок для прогноза"
          : analysis.status === "on-track"
            ? "Срок реалистичен"
            : analysis.status === "risk"
              ? `Срок напряженный, не хватает ${formatMoney(analysis.gap)} / мес.`
              : `Не хватает ${formatMoney(analysis.gap)} / мес.`;

  return (
    <article className="goal-card">
      <div className="goal-card-top">
        <span className="goal-icon" style={{ color: goal.color, background: `${goal.color}18` }}>
          {goal.type === "shared" ? <Users size={17} /> : <Target size={17} />}
        </span>
        <div className="goal-main">
          <input
            aria-label="Название цели"
            className="plain-input goal-title-input"
            placeholder="Название цели"
            value={goal.title}
            onChange={(event) => onUpdate({ title: event.target.value })}
          />
          <span>{ownerLabel} · {priorityOptions.find((item) => item.value === goal.priority)?.label || "Приоритет"}</span>
        </div>
        <button className="ghost-icon" onClick={onRemove} aria-label="Удалить цель" title="Удалить">
          <Trash2 size={15} />
        </button>
      </div>

      <div className="progress-bar" aria-label="Прогресс цели">
        <span style={{ width: `${progress * 100}%`, background: goal.color }} />
      </div>

      <div className="goal-values">
        <Field label="Накоплено">
          <NumberField ariaLabel="Накоплено" value={goal.saved} onChange={(saved) => onUpdate({ saved })} />
        </Field>
        <Field label="Цель">
          <NumberField ariaLabel="Цель" value={goal.target} onChange={(target) => onUpdate({ target })} />
        </Field>
      </div>

      <div className="goal-meta-grid">
        <Field label="Тип">
          <select value={goal.type} onChange={(event) => onUpdate({ type: event.target.value })}>
            <option value="shared">Общая</option>
            <option value="personal">Личная</option>
          </select>
        </Field>
        <Field label="Приоритет">
          <select value={goal.priority} onChange={(event) => onUpdate({ priority: clampNumber(event.target.value) || 1 })}>
            {priorityOptions.map((priority) => (
              <option value={priority.value} key={priority.value}>{priority.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Срок, мес.">
          <NumberField ariaLabel="Желаемый срок цели в месяцах" value={goal.deadlineMonths} onChange={(deadlineMonths) => onUpdate({ deadlineMonths })} />
        </Field>
        {goal.type === "personal" && (
          <Field label="Кто копит">
            <select value={goal.ownerId || ""} onChange={(event) => onUpdate({ ownerId: event.target.value })}>
              <option value="">Не выбран</option>
              {members.map((member) => (
                <option value={member.id} key={member.id}>{displayName(member)}</option>
              ))}
            </select>
          </Field>
        )}
      </div>

      <div className="recommendation-row three">
        <div>
          <span>Рекомендация</span>
          <strong>{formatMoney(analysis.recommended)} / мес.</strong>
        </div>
        <div>
          <span>Чтобы успеть</span>
          <strong>{analysis.requiredMonthly ? `${formatMoney(analysis.requiredMonthly)} / мес.` : "нет срока"}</strong>
        </div>
        <div>
          <span>Прогноз</span>
          <strong>{analysis.monthsAtCurrent ? `${analysis.monthsAtCurrent} мес.` : "нет темпа"}</strong>
        </div>
      </div>

      <p className={`goal-status ${statusTone === "danger" ? "danger-text" : statusTone === "warning" ? "warning-text" : "success-text"}`}>{statusLabel}</p>

      {goal.type === "shared" && analysis.recommended > 0 && (
        <div className="member-contribs">
          {members.map((member) => (
            <span key={member.id}>
              <i style={{ background: member.color }} />
              {displayName(member)}: {formatMoney(analysis.contributionByMember?.[member.id] || 0)}
            </span>
          ))}
          <span>{contributionMode === "income" ? "по доходу" : contributionMode === "equal" ? "поровну" : "вручную"}</span>
        </div>
      )}
    </article>
  );
}

function ScenarioPanel({ scenario, setScenario, model, scenarioModel }) {
  const goalDelta = scenarioModel.goalBudget - model.goalBudget;
  const cushionDelta = scenarioModel.cushionContribution - model.cushionContribution;
  const baseFirstGoal = model.goals.find((goal) => goal.analysis.monthsAtCurrent);
  const scenarioFirstGoal = scenarioModel.goals.find((goal) => goal.id === baseFirstGoal?.id);
  const monthGain =
    baseFirstGoal?.analysis.monthsAtCurrent && scenarioFirstGoal?.analysis.monthsAtCurrent
      ? baseFirstGoal.analysis.monthsAtCurrent - scenarioFirstGoal.analysis.monthsAtCurrent
      : 0;

  return (
    <section className="panel scenario-panel">
      <div className="panel-header">
        <div>
          <h2>Сценарии “что если”</h2>
          <span>Мгновенно показывает, как решения меняют план</span>
        </div>
        <SlidersHorizontal size={21} />
      </div>

      <div className="scenario-grid">
        <Field label="Доход +">
          <NumberField ariaLabel="Увеличение дохода" value={scenario.incomeDelta} onChange={(incomeDelta) => setScenario((current) => ({ ...current, incomeDelta }))} />
        </Field>
        <Field label="Расходы -">
          <NumberField ariaLabel="Снижение обязательных расходов" value={scenario.expenseCut} onChange={(expenseCut) => setScenario((current) => ({ ...current, expenseCut }))} />
        </Field>
        <Field label="Срок целей + мес.">
          <NumberField ariaLabel="Перенос целей на месяцы" value={scenario.deadlineExtraMonths} onChange={(deadlineExtraMonths) => setScenario((current) => ({ ...current, deadlineExtraMonths }))} />
        </Field>
        <Field label="Режим">
          <select value={scenario.modeKey} onChange={(event) => setScenario((current) => ({ ...current, modeKey: event.target.value }))}>
            {Object.entries(accumulationModes).map(([key, mode]) => (
              <option value={key} key={key}>{mode.label}</option>
            ))}
          </select>
        </Field>
      </div>

      <label className="toggle-row">
        <input
          type="checkbox"
          checked={scenario.removeSubscriptions}
          onChange={(event) => setScenario((current) => ({ ...current, removeSubscriptions: event.target.checked }))}
        />
        <span>Проверить бюджет без подписок</span>
      </label>

      <div className="planner-metrics">
        <div>
          <span>На цели</span>
          <strong>{goalDelta >= 0 ? "+" : ""}{formatMoney(goalDelta)}</strong>
        </div>
        <div>
          <span>В подушку</span>
          <strong>{cushionDelta >= 0 ? "+" : ""}{formatMoney(cushionDelta)}</strong>
        </div>
      </div>
      <p className="scenario-note">
        {monthGain > 0
          ? `Первая цель может быть достигнута на ${monthGain} мес. раньше.`
          : "Измените параметры, чтобы увидеть ускорение целей."}
      </p>
    </section>
  );
}

function HistoryPanel({ history, onSave, onRemove }) {
  const maxValue = Math.max(...history.map((item) => Math.max(item.income, item.required, item.goalBudget)), 1);

  return (
    <section className="panel" id="history">
      <div className="panel-header">
        <div>
          <h2>История месяцев</h2>
          <span>Доходы, расходы, остаток, цели и подушка по месяцам</span>
        </div>
        <button className="icon-button" onClick={onSave} aria-label="Сохранить месяц" title="Сохранить">
          <Plus size={18} />
        </button>
      </div>

      {history.length === 0 ? (
        <EmptyState
          icon={<History size={20} />}
          title="История пока пустая"
          text="Сохраните месяц, чтобы видеть динамику доходов, расходов и накоплений."
          actionLabel="Сохранить месяц"
          onAction={onSave}
        />
      ) : (
        <div className="history-list">
          {history.map((item) => (
            <article className="history-row" key={item.id}>
              <div>
                <strong>{item.month}</strong>
                <span>Остаток {formatMoney(item.free)} · цели {formatMoney(item.goalBudget)}</span>
              </div>
              <div className="mini-bars" aria-label="График месяца">
                <span style={{ height: `${Math.max((item.income / maxValue) * 100, 4)}%` }} title="Доходы" />
                <span style={{ height: `${Math.max((item.required / maxValue) * 100, 4)}%` }} title="Расходы" />
                <span style={{ height: `${Math.max((item.goalBudget / maxValue) * 100, 4)}%` }} title="Накопления" />
              </div>
              <button className="ghost-icon" onClick={() => onRemove(item.id)} aria-label="Удалить месяц" title="Удалить">
                <Trash2 size={15} />
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default App;
