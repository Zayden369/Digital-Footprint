const factors = {
  regionKgPerKwh: {
    us: 0.39,
    eu: 0.25,
    india: 0.71,
    lowCarbon: 0.08
  },
  gasKgPerTherm: 5.3,
  carKgPerMile: 0.36,
  shortFlightTonnes: 0.25,
  longFlightTonnes: 1.1,
  dietTonnes: {
    meatDaily: 2.6,
    mixed: 2.0,
    pescatarian: 1.65,
    vegetarian: 1.35,
    vegan: 1.0
  },
  shoppingTonnes: {
    low: 1.0,
    average: 1.7,
    high: 2.6
  }
};

const labels = {
  electricity: "Home power",
  gas: "Heating",
  car: "Driving",
  flights: "Flights",
  diet: "Food",
  shopping: "Purchases"
};

const colors = {
  electricity: "#1f7a4d",
  gas: "#b56b17",
  car: "#356a9a",
  flights: "#0f6f78",
  diet: "#b24b45",
  shopping: "#6a5a93"
};

const actions = [
  {
    id: "thermostat",
    category: "gas",
    title: "Tune heating and cooling",
    text: "Set a tighter schedule, seal drafty gaps, and lower heating demand during sleeping hours.",
    estimate: ({ totals }) => Math.min(totals.gas * 0.18, 0.9),
    condition: ({ totals }) => totals.gas > 0.35
  },
  {
    id: "greenPower",
    category: "electricity",
    title: "Switch to cleaner electricity",
    text: "Choose renewable supply where available or prioritize appliances that run when the grid is cleaner.",
    estimate: ({ totals, profile }) => profile.region === "lowCarbon" ? 0.1 : Math.min(totals.electricity * 0.55, 2.2),
    condition: ({ totals }) => totals.electricity > 0.5
  },
  {
    id: "driveLess",
    category: "car",
    title: "Replace two car trips each week",
    text: "Batch errands, carpool, bike, or use transit for the trips that are easiest to repeat.",
    estimate: ({ profile }) => Math.min(profile.carMiles * 52 * factors.carKgPerMile * 0.18 / 1000, 1.4),
    condition: ({ profile }) => profile.carMiles >= 45
  },
  {
    id: "efficientCar",
    category: "car",
    title: "Plan the next vehicle around efficiency",
    text: "If a car change is coming, compare lifetime fuel or charging emissions before purchase.",
    estimate: ({ totals }) => Math.min(totals.car * 0.35, 1.8),
    condition: ({ totals }) => totals.car > 1.4
  },
  {
    id: "flightSwap",
    category: "flights",
    title: "Swap one flight with a lower-carbon option",
    text: "Use rail for regional travel, combine trips, or choose one fewer long-distance flight this year.",
    estimate: ({ profile }) => profile.longFlights > 0 ? 1.1 : 0.25,
    condition: ({ profile }) => profile.shortFlights + profile.longFlights > 0
  },
  {
    id: "plantMeals",
    category: "diet",
    title: "Make three meals plant-forward each week",
    text: "Shift the highest-impact meals first: beef and lamb swaps usually matter more than small tweaks.",
    estimate: ({ profile }) => profile.diet === "vegan" ? 0.05 : profile.diet === "vegetarian" ? 0.15 : 0.45,
    condition: ({ profile }) => profile.diet !== "vegan"
  },
  {
    id: "buyLess",
    category: "shopping",
    title: "Create a 30-day pause list",
    text: "Delay nonessential purchases, buy durable replacements, and repair items that still work.",
    estimate: ({ totals }) => Math.min(totals.shopping * 0.22, 0.75),
    condition: ({ profile }) => profile.shopping !== "low"
  },
  {
    id: "homeAudit",
    category: "electricity",
    title: "Run a weekend home energy audit",
    text: "Find standby loads, improve lighting, clean filters, and target the appliances used every day.",
    estimate: ({ totals }) => Math.min(totals.electricity * 0.12, 0.45),
    condition: ({ totals }) => totals.electricity > 0.25
  }
];

const state = {
  selectedActions: new Set(JSON.parse(localStorage.getItem("selectedActions") || "[]"))
};

const form = document.querySelector("#profileForm");
const chart = document.querySelector("#footprintChart");
const ctx = chart.getContext("2d");

function readProfile() {
  return {
    household: numberValue("household", 1),
    region: value("region"),
    electricity: numberValue("electricity", 0),
    gas: numberValue("gas", 0),
    carMiles: numberValue("carMiles", 0),
    shortFlights: numberValue("shortFlights", 0),
    longFlights: numberValue("longFlights", 0),
    diet: value("diet"),
    shopping: value("shopping")
  };
}

function value(id) {
  return document.getElementById(id).value;
}

function numberValue(id, fallback) {
  const parsed = Number(document.getElementById(id).value);
  return Number.isFinite(parsed) ? Math.max(parsed, 0) : fallback;
}

function calculate(profile) {
  const household = Math.max(profile.household, 1);
  const electricity = profile.electricity * 12 * factors.regionKgPerKwh[profile.region] / 1000 / household;
  const gas = profile.gas * 12 * factors.gasKgPerTherm / 1000 / household;
  const car = profile.carMiles * 52 * factors.carKgPerMile / 1000;
  const flights = profile.shortFlights * factors.shortFlightTonnes + profile.longFlights * factors.longFlightTonnes;
  const diet = factors.dietTonnes[profile.diet];
  const shopping = factors.shoppingTonnes[profile.shopping];
  const totals = { electricity, gas, car, flights, diet, shopping };
  const total = Object.values(totals).reduce((sum, item) => sum + item, 0);
  return { totals, total };
}

function buildContext(profile, result) {
  const sorted = Object.entries(result.totals).sort((a, b) => b[1] - a[1]);
  const largest = sorted[0];
  const tags = [
    `${labels[largest[0]]} is your largest source`,
    profile.household > 1 ? "Home energy is shared per person" : "Single-person household",
    result.total > 12 ? "High-impact profile" : result.total > 6 ? "Moderate-impact profile" : "Low-impact profile"
  ];

  if (profile.longFlights > 0) tags.push("Long-haul travel detected");
  if (profile.carMiles < 40) tags.push("Low driving baseline");
  if (profile.diet === "vegan" || profile.diet === "vegetarian") tags.push("Lower-food footprint");
  return { largest, tags };
}

function rankActions(profile, result) {
  return actions
    .filter((action) => action.condition({ profile, totals: result.totals }))
    .map((action) => ({
      ...action,
      impact: Math.max(action.estimate({ profile, totals: result.totals }), 0)
    }))
    .sort((a, b) => b.impact - a.impact)
    .slice(0, 6);
}

function render() {
  const profile = readProfile();
  const result = calculate(profile);
  const context = buildContext(profile, result);
  const recommended = rankActions(profile, result);
  const selectedImpact = recommended
    .filter((action) => state.selectedActions.has(action.id))
    .reduce((sum, action) => sum + action.impact, 0);

  document.querySelector("#totalFootprint").textContent = result.total.toFixed(1);
  document.querySelector("#scoreValue").textContent = score(result.total).grade;
  document.querySelector("#scoreLabel").textContent = score(result.total).label;
  document.querySelector("#assistantTitle").textContent = `${labels[context.largest[0]]} deserves attention`;
  document.querySelector("#assistantMessage").textContent = assistantSummary(profile, result, context, recommended);
  document.querySelector("#potentialReduction").textContent = `${sumImpact(recommended).toFixed(1)} t`;
  document.querySelector("#newEstimate").textContent = `${Math.max(result.total - selectedImpact, 0).toFixed(1)} t`;
  document.querySelector("#activeActions").textContent = recommended.filter((action) => state.selectedActions.has(action.id)).length;
  document.querySelector("#percentReduced").textContent = `${Math.round(selectedImpact / Math.max(result.total, 0.1) * 100)}%`;

  renderTags(context.tags);
  renderActions(recommended);
  drawChart(result.totals);
}

function score(total) {
  if (total < 4) return { grade: "A", label: "Light footprint" };
  if (total < 7) return { grade: "B", label: "Below average" };
  if (total < 11) return { grade: "C", label: "Room to improve" };
  if (total < 16) return { grade: "D", label: "High footprint" };
  return { grade: "E", label: "Priority profile" };
}

function assistantSummary(profile, result, context, recommended) {
  const largestName = labels[context.largest[0]].toLowerCase();
  const topAction = recommended[0];
  const total = result.total.toFixed(1);

  if (!topAction) {
    return `Your estimate is ${total} tonnes CO2e per year. You are already starting from a low-impact pattern, so the best next move is tracking habits over time and avoiding rebound purchases.`;
  }

  if (context.largest[0] === "flights") {
    return `Your estimate is ${total} tonnes CO2e per year, and flights are doing the most work here. The fastest improvement is usually fewer or combined long-distance trips. Start with "${topAction.title}" for about ${topAction.impact.toFixed(1)} tonnes of possible savings.`;
  }

  if (context.largest[0] === "car") {
    return `Your estimate is ${total} tonnes CO2e per year, with driving as the biggest lever. Because your weekly miles are ${profile.carMiles}, repeatable route changes beat one-time gestures. Start with "${topAction.title}" for about ${topAction.impact.toFixed(1)} tonnes.`;
  }

  return `Your estimate is ${total} tonnes CO2e per year. The largest source is ${largestName}, so I ranked actions that lower that category first while keeping them realistic. Start with "${topAction.title}" for about ${topAction.impact.toFixed(1)} tonnes of possible savings.`;
}

function renderTags(tags) {
  const container = document.querySelector("#contextTags");
  container.innerHTML = "";
  tags.forEach((tag) => {
    const item = document.createElement("span");
    item.className = "tag";
    item.textContent = tag;
    container.appendChild(item);
  });
}

function renderActions(recommended) {
  const container = document.querySelector("#actionList");
  container.innerHTML = "";

  recommended.forEach((action) => {
    const card = document.createElement("article");
    card.className = "action-card";
    card.innerHTML = `
      <div>
        <p class="eyebrow">${labels[action.category]}</p>
        <h4>${action.title}</h4>
      </div>
      <p>${action.text}</p>
      <div class="action-meta">
        <span class="impact">${action.impact.toFixed(1)} t CO2e</span>
        <label class="toggle" title="Track this action">
          <input type="checkbox" ${state.selectedActions.has(action.id) ? "checked" : ""} data-action="${action.id}">
          <span aria-hidden="true"></span>
        </label>
      </div>
    `;
    container.appendChild(card);
  });
}

function drawChart(totals) {
  const width = chart.width;
  const height = chart.height;
  const padding = 42;
  const plotWidth = width - padding * 2;
  const entries = Object.entries(totals);
  const max = Math.max(...entries.map((entry) => entry[1]), 1);

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#fbfdfb";
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#17201c";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText("Emissions by category", padding, 36);

  entries.forEach(([key, amount], index) => {
    const y = 70 + index * 45;
    const barWidth = amount / max * plotWidth;

    ctx.fillStyle = "#e6eee9";
    roundRect(ctx, padding, y, plotWidth, 22, 8);
    ctx.fill();

    ctx.fillStyle = colors[key];
    roundRect(ctx, padding, y, Math.max(barWidth, 3), 22, 8);
    ctx.fill();

    ctx.fillStyle = "#243129";
    ctx.font = "700 14px system-ui, sans-serif";
    ctx.fillText(labels[key], padding, y - 8);
    ctx.fillStyle = "#56645b";
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.fillText(`${amount.toFixed(1)} t`, padding + plotWidth - 42, y - 8);
  });

  ctx.fillStyle = "#647067";
  ctx.font = "13px system-ui, sans-serif";
  ctx.fillText("Estimates are directional and intended for personal planning.", padding, height - 24);
}

function roundRect(context, x, y, width, height, radius) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + safeRadius, y);
  context.arcTo(x + width, y, x + width, y + height, safeRadius);
  context.arcTo(x + width, y + height, x, y + height, safeRadius);
  context.arcTo(x, y + height, x, y, safeRadius);
  context.arcTo(x, y, x + width, y, safeRadius);
  context.closePath();
}

function sumImpact(recommended) {
  return recommended.reduce((sum, action) => sum + action.impact, 0);
}

function answerQuestion(question) {
  const profile = readProfile();
  const result = calculate(profile);
  const context = buildContext(profile, result);
  const recommended = rankActions(profile, result);
  const lower = question.toLowerCase();

  if (!question.trim()) {
    return "Ask me about a category or a tradeoff and I will use your current profile to answer.";
  }

  if (lower.includes("commute") || lower.includes("car") || lower.includes("drive")) {
    const car = result.totals.car.toFixed(1);
    const action = recommended.find((item) => item.category === "car");
    return action
      ? `Driving is about ${car} tonnes for you. The practical first move is "${action.title}", because it fits your weekly mileage and could save around ${action.impact.toFixed(1)} tonnes.`
      : `Driving is only about ${car} tonnes here, so I would protect that low baseline and focus on ${labels[context.largest[0]].toLowerCase()} first.`;
  }

  if (lower.includes("food") || lower.includes("diet") || lower.includes("meat")) {
    const action = recommended.find((item) => item.category === "diet");
    return action
      ? `Your food estimate is ${result.totals.diet.toFixed(1)} tonnes. A few plant-forward meals can help without requiring an all-or-nothing diet change.`
      : `Your diet is already one of the lower-carbon patterns in this model, so the next best gains are outside food.`;
  }

  if (lower.includes("flight") || lower.includes("travel")) {
    const action = recommended.find((item) => item.category === "flights");
    return action
      ? `Travel stands out because flights add emissions quickly. One changed trip could save about ${action.impact.toFixed(1)} tonnes in this profile.`
      : "You do not have flights in the current profile, so there is no flight reduction to chase right now.";
  }

  if (lower.includes("energy") || lower.includes("electric") || lower.includes("home")) {
    const action = recommended.find((item) => item.category === "electricity" || item.category === "gas");
    return action
      ? `Home energy is ${(result.totals.electricity + result.totals.gas).toFixed(1)} tonnes per person. I would start with "${action.title}" because it targets your larger home-energy source.`
      : "Home energy is relatively low in this profile, so keep bills monitored and prioritize the largest category instead.";
  }

  if (lower.includes("why") || lower.includes("priority") || lower.includes("best")) {
    const top = recommended[0];
    return top
      ? `I prioritize by impact first, then by fit with your context. That is why "${top.title}" is first: it targets ${labels[top.category].toLowerCase()} and has the biggest estimated reduction.`
      : "There is no single large lever in this profile. The best strategy is maintenance, tracking, and avoiding new high-emission habits.";
  }

  return `Based on your current profile, ${labels[context.largest[0]].toLowerCase()} is the main lever. Try asking about commuting, food, home energy, or travel for a more specific recommendation.`;
}

form.addEventListener("input", render);

document.querySelector("#actionList").addEventListener("change", (event) => {
  const id = event.target.dataset.action;
  if (!id) return;

  if (event.target.checked) {
    state.selectedActions.add(id);
  } else {
    state.selectedActions.delete(id);
  }

  localStorage.setItem("selectedActions", JSON.stringify([...state.selectedActions]));
  render();
});

document.querySelector("#askButton").addEventListener("click", () => {
  const input = document.querySelector("#assistantInput");
  document.querySelector("#assistantReply").textContent = answerQuestion(input.value);
});

document.querySelector("#assistantInput").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    document.querySelector("#askButton").click();
  }
});

render();
