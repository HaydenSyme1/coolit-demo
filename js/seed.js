// Demo data. In production this comes from the backend; here it seeds localStorage
// so the prototype feels like a live system (history, sales, staff, partners).

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const VENUES = [
  { id: 'bassment', name: 'Bassment', area: 'Gbar Complex', address: 'Gbar Complex, Liverpool', lat: 53.4036, lng: -2.9817 },
  { id: 'peacock', name: 'Peacock & Moloko', area: 'Seel Street', address: 'Seel Street, Liverpool', lat: 53.4019, lng: -2.9790 },
  { id: 'level', name: 'LEVEL Nightclub', area: 'Fleet Street', address: 'Fleet Street, Liverpool', lat: 53.4030, lng: -2.9808 },
  { id: 'heebies', name: 'Heebie Jeebies', area: 'Seel Street', address: 'Seel Street, Liverpool', lat: 53.4022, lng: -2.9796 },
  { id: 'fiftyfour', name: '54', area: 'Seel Street', address: '21 Seel Street, Liverpool, L1 4AU', lat: 53.4024, lng: -2.9812 },
  { id: 'electrik', name: 'Electrik Warehouse', area: 'Fleet Street', address: 'Fleet Street, Liverpool', lat: 53.4033, lng: -2.9800 },
];

// Weekly series. day: 0 = Sun … 6 = Sat. Tiers sell in order; `door` tiers are on-the-night only.
export const SERIES = [
  {
    key: 'moda', title: 'MODA', day: 1, venueId: 'bassment', tag: 'MODA Mondays', color: '#bf5af2',
    capacity: 650, pull: 0.88,
    description: "Liverpool's iconic Monday student night. Unbeatable drink deals, double vodka promos and full visual production.",
    lineup: 'House · Tech · Hip-Hop · Student Anthems',
    tiers: [['Early Bird', 1, 150], ['2nd Release', 2, 250], ['Final Release', 3, 250], ['On the Night', 4, 0, true]],
  },
  {
    key: 'skint', title: 'SKINT Tuesdays', day: 2, venueId: 'peacock', tag: 'SKINT', color: '#5e5ce6',
    capacity: 800, pull: 0.8,
    description: "Liverpool's longest-running student night across two legendary venues. Cheap drinks, big tunes.",
    lineup: 'House · Tech · Hip-Hop · Student Anthems',
    tiers: [['Pre-Midnight Entry', 1, 120], ['1st Release', 1, 180], ['2nd Release', 3, 250], ['3rd Release', 4, 150], ['Final Release', 5, 100], ['On the Night', 5, 0, true]],
  },
  {
    key: 'wlw', title: 'We Love Wednesdays', day: 3, venueId: 'level', tag: 'Biggest Wednesday', color: '#ff375f',
    capacity: 1200, pull: 0.94,
    description: "Liverpool's massive mid-week institution across 3 floors. Guest hosts, giveaways and state-of-the-art light shows.",
    lineup: 'Floor 1: House & Bass · Floor 2: Hip-Hop & RnB · Floor 3: Pop & Cheese',
    tiers: [['Early Bird', 1, 250], ['1st Release', 2, 350], ['2nd Release', 3, 350], ['Final Release', 5, 250], ['On the Night', 5, 0, true]],
  },
  {
    key: 'antics', title: 'Dirty Antics', day: 4, venueId: 'heebies', tag: 'Thursday Night', color: '#ff9f0a',
    capacity: 900, pull: 0.82,
    description: "The UK's biggest Thursday across 3 floors and the iconic Heebies courtyard. Tech house in the basement, outdoor party vibes all night.",
    lineup: 'Tech House · Disco · Urban · Garage',
    tiers: [['Pre-Midnight Entry', 1, 150], ['Early Bird', 1, 200], ['1st Release', 3, 300], ['2nd Release', 5, 250], ['On the Night', 5, 0, true]],
  },
  {
    key: 'groove', title: 'Grooveworks', day: 5, venueId: 'fiftyfour', tag: "Liverpool's Biggest Friday", color: '#ff6482',
    capacity: 700, pull: 0.76,
    description: "Liverpool's biggest Friday at the iconic 54. High-energy house, techno and disco from residents and special guests, plus the Garden Disco.",
    lineup: 'House · Techno · Disco',
    tiers: [['Pre-Midnight Entry', 1, 150], ['1st Release', 3, 300], ['2nd Release', 5, 250], ['On the Night', 5, 0, true]],
  },
  {
    key: 'space', title: 'Space Saturdays', day: 6, venueId: 'electrik', tag: 'Saturday Main Event', color: '#0a84ff',
    capacity: 1400, pull: 0.85,
    description: "Liverpool's ultimate Saturday across 4 rooms. Advance discount entry with £4 double vodka & mixers all night.",
    lineup: 'Indie & Rock · House · Hip-Hop · Pop',
    tiers: [['Pre-Midnight Entry', 1, 200], ['1st Release', 1, 250], ['2nd Release', 3, 350], ['3rd Release', 4, 300], ['Final Release', 5, 300], ['On the Night', 5, 0, true]],
  },
];

const FIRST = ['Amelia', 'Oliver', 'Isla', 'Jack', 'Ava', 'Harry', 'Mia', 'Leo', 'Grace', 'Charlie', 'Freya', 'Alfie', 'Ella', 'Theo', 'Lily', 'Oscar', 'Sophie', 'Noah', 'Evie', 'Archie', 'Ruby', 'Jacob', 'Poppy', 'Max', 'Chloe', 'Ethan', 'Zara', 'Sam', 'Niamh', 'Kai'];
const LAST = ['Smith', 'Jones', 'Taylor', 'Brown', 'Williams', 'Wilson', 'Evans', 'Thomas', 'Roberts', 'Walker', 'Wright', 'Hughes', 'Green', 'Hall', 'Clarke', 'Murphy', 'Kelly', 'Patel', 'Khan', 'Owen'];
export const randomName = (r) => `${FIRST[Math.floor(r() * FIRST.length)]} ${LAST[Math.floor(r() * LAST.length)]}`;

/** Start/end Date objects for a series night on a given calendar date (ends 4am next day). */
export function nightTimes(dateLike) {
  const start = new Date(dateLike); start.setHours(22, 30, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1); end.setHours(4, 0, 0, 0);
  return { start, end };
}

/** Next occurrence of weekday `day` whose night hasn't finished yet. */
export function nextOccurrence(day, now = new Date()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  // If it's before 4am, last night's event may still be running.
  const early = new Date(now); early.setDate(early.getDate() - 1);
  if (now.getHours() < 4 && early.getDay() === day) { d.setDate(d.getDate() - 1); return d; }
  let diff = (day - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + diff);
  return d;
}

/** Fill tiers in order up to `sold` tickets. Mutates tiers. */
export function distributeSales(tiers, sold) {
  let left = sold;
  for (const t of tiers) {
    if (t.door) { t.sold = 0; continue; }
    const take = Math.min(t.allocation, left);
    t.sold = take;
    left -= take;
  }
}

export function makeTiers(series) {
  return series.tiers.map(([name, price, allocation, door], i) => ({
    id: `${series.key}-t${i}`, name, price, allocation, door: !!door, sold: 0,
  }));
}

/** Simulated arrival curve: share of door scans per 30-min slot from 22:00 to 02:00. */
export const ARRIVAL_SLOTS = ['22:00', '22:30', '23:00', '23:30', '00:00', '00:30', '01:00', '01:30', '02:00'];
export function arrivalCurve(r, total) {
  const weights = [0.03, 0.09, 0.17, 0.24, 0.2, 0.12, 0.08, 0.05, 0.02].map((w) => w * (0.8 + r() * 0.4));
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => Math.round((w / sum) * total));
}

export function simulateEvent(series, date, r) {
  const { start, end } = nightTimes(date);
  const tiers = makeTiers(series);
  const daysAway = Math.max(0, (start - Date.now()) / 86400000);
  // Closer nights have sold more.
  const fill = Math.min(0.97, series.pull * (0.95 - daysAway * 0.1) * (0.85 + r() * 0.2));
  const onlineCap = tiers.reduce((a, t) => a + (t.door ? 0 : t.allocation), 0);
  distributeSales(tiers, Math.round(onlineCap * Math.max(0.08, fill)));
  return {
    id: `${series.key}-${start.toISOString().slice(0, 10)}`,
    seriesKey: series.key,
    title: series.title,
    venueId: series.venueId,
    tag: series.tag,
    color: series.color,
    description: series.description,
    lineup: series.lineup,
    capacity: series.capacity,
    start: start.toISOString(),
    end: end.toISOString(),
    status: 'published',
    recurring: true,
    tiers,
    rewardEntries: 0,
    checkIns: 0,
    doorSales: 0,
    arrivals: ARRIVAL_SLOTS.map(() => 0),
  };
}

export function buildSeed() {
  const r = rng(20261102);
  const now = new Date();

  // Upcoming week: one instance per series.
  const events = SERIES.map((s) => simulateEvent(s, nextOccurrence(s.day, now), r))
    .sort((a, b) => new Date(a.start) - new Date(b.start));

  // History: last 8 weeks of each series, aggregated.
  const history = [];
  for (const s of SERIES) {
    const first = nextOccurrence(s.day, now);
    for (let w = 1; w <= 8; w++) {
      const d = new Date(first); d.setDate(d.getDate() - 7 * w);
      const tiers = makeTiers(s);
      const onlineCap = tiers.reduce((a, t) => a + (t.door ? 0 : t.allocation), 0);
      const seasonal = w > 6 ? 1.05 : 1; // freshers bump
      const sold = Math.round(onlineCap * Math.min(0.99, s.pull * seasonal * (0.78 + r() * 0.22)));
      distributeSales(tiers, sold);
      const doorTier = tiers.find((t) => t.door);
      const doorSales = Math.round(s.capacity * 0.06 * r());
      const revenue = tiers.reduce((a, t) => a + t.sold * t.price, 0) + doorSales * (doorTier ? doorTier.price : 5);
      const checkIns = Math.round(sold * (0.82 + r() * 0.12)) + doorSales;
      history.push({
        id: `${s.key}-${d.toISOString().slice(0, 10)}`,
        seriesKey: s.key, title: s.title, venueId: s.venueId, color: s.color,
        start: nightTimes(d).start.toISOString(),
        capacity: s.capacity,
        ticketsSold: sold, doorSales, revenue, checkIns,
        rewardEntries: Math.round(r() * 14),
        tiers: tiers.filter((t) => !t.door).map((t) => ({ name: t.name, price: t.price, sold: t.sold })),
        arrivals: arrivalCurve(r, checkIns),
      });
    }
  }
  history.sort((a, b) => new Date(a.start) - new Date(b.start));

  // Door-list tickets for the next night so the scanner has something to scan.
  const tickets = [];
  const next = events[0];
  const sellable = next.tiers.filter((t) => t.sold > 0 && !t.door);
  for (let i = 0; i < 36; i++) {
    const tier = sellable[Math.floor(r() * sellable.length)];
    tickets.push({
      id: `tk-seed-${i}`,
      code: makeCode(r),
      eventId: next.id,
      tierId: tier.id,
      tierName: tier.name,
      price: tier.price,
      holder: randomName(r),
      userId: `guest-${i}`,
      purchasedAt: new Date(now - r() * 5 * 86400000).toISOString(),
      scannedAt: null,
      kind: 'ticket',
    });
  }

  // The demo customer already has one ticket in their wallet.
  const mine = events[1];
  const myTier = mine.tiers.find((t) => !t.door && t.sold < t.allocation) || mine.tiers[0];
  tickets.push({
    id: 'tk-me-1', code: makeCode(r), eventId: mine.id, tierId: myTier.id, tierName: myTier.name,
    price: myTier.price, holder: 'Hayden Syme', userId: 'me',
    purchasedAt: new Date(now - 86400000).toISOString(), scannedAt: null, kind: 'ticket',
  });

  const staff = [
    { id: 'st-1', name: 'Hayden Syme', role: 'Manager', email: '', phone: '07700 900101', hourlyRate: 15, pin: '1234', active: true },
    { id: 'st-2', name: 'Priya Shah', role: 'Door', email: '', phone: '07700 900102', hourlyRate: 11.5, pin: '4321', active: true },
    { id: 'st-3', name: 'Callum Reid', role: 'Door', email: '', phone: '07700 900103', hourlyRate: 11.5, pin: '2222', active: true },
    { id: 'st-4', name: 'Megan Doyle', role: 'Promoter', email: '', phone: '07700 900104', hourlyRate: 12.71, pin: '3333', active: true },
    { id: 'st-5', name: 'Tom Fletcher', role: 'Security', email: '', phone: '07700 900105', hourlyRate: 14, pin: '5555', active: true },
    { id: 'st-6', name: 'Aisha Bello', role: 'Bar', email: '', phone: '07700 900106', hourlyRate: 12.71, pin: '6666', active: true },
    { id: 'st-7', name: 'Ryan Kerr', role: 'Security', email: '', phone: '07700 900107', hourlyRate: 14, pin: '7777', active: true },
    { id: 'st-8', name: 'Lucy Grant', role: 'Promoter', email: '', phone: '07700 900108', hourlyRate: 12.71, pin: '8888', active: true },
  ];

  // Shifts for the next three nights.
  const shifts = [];
  const plan = [['st-1', 'Manager', '21:30', '04:00'], ['st-2', 'Door', '22:00', '02:00'], ['st-3', 'Door', '22:00', '02:00'], ['st-5', 'Security', '22:00', '04:00'], ['st-4', 'Promoter', '20:00', '23:30']];
  events.slice(0, 3).forEach((e, ei) => {
    plan.forEach(([staffId, role, start, end], pi) => {
      if (ei === 2 && pi > 2) return; // leave gaps later in the week to fill in
      shifts.push({ id: `sh-${ei}-${pi}`, eventId: e.id, staffId, role, start, end, confirmed: ei === 0 });
    });
  });

  const partners = [
    {
      id: 'pt-1', name: 'Seel St Kebab House', category: 'Late-night food', emoji: '🥙', color: '#ff9f0a',
      offer: '20% off any wrap after 2am', code: 'COOLIT20', venueIds: ['peacock', 'heebies', 'fiftyfour'],
      walkMins: 2, placements: ['home', 'ticket', 'checkout'], weeklyFee: 45, active: true,
      impressions: 18420, clicks: 1290,
    },
    {
      id: 'pt-2', name: 'Slice Republic', category: 'Pizza', emoji: '🍕', color: '#ff453a',
      offer: '£3 slice + can with your ticket', code: 'SLICE3', venueIds: ['level', 'electrik', 'bassment'],
      walkMins: 4, placements: ['home', 'ticket'], weeklyFee: 35, active: true,
      impressions: 12960, clicks: 702,
    },
    {
      id: 'pt-3', name: 'NightRide Taxis', category: 'Travel home', emoji: '🚕', color: '#ffd60a',
      offer: '£2 off your ride home', code: 'RIDEHOME', venueIds: VENUES.map((v) => v.id),
      walkMins: 0, placements: ['ticket', 'checkout'], weeklyFee: 60, active: true,
      impressions: 9410, clicks: 866,
    },
    {
      id: 'pt-4', name: 'The Pre-Drinks Co.', category: 'Bar', emoji: '🍸', color: '#64d2ff',
      offer: '2-for-1 cocktails before 10pm', code: 'PRE241', venueIds: ['heebies', 'fiftyfour', 'peacock'],
      walkMins: 3, placements: ['home'], weeklyFee: 30, active: false,
      impressions: 4210, clicks: 188,
    },
  ];

  const loyalty = {
    enabled: true,
    stampsForFreeEntry: 5,
    drinksEnabled: false,
    stampsForDrink: 3,
    levels: [
      { name: 'Fresher', minVisits: 0, perk: 'Collect a stamp every night you attend' },
      { name: 'Regular', minVisits: 10, perk: 'Early access to new ticket releases' },
      { name: 'Legend', minVisits: 25, perk: 'Queue-jump lane at every venue' },
    ],
    members: 4380,
    redemptions: history.reduce((a, h) => a + h.rewardEntries, 0),
  };

  const user = {
    id: 'me', name: 'Hayden Syme', email: 'Hayden.Syme@student.liverpool.ac.uk', uni: 'University of Liverpool',
    stamps: 3, lifetimeVisits: 8, joined: new Date(now - 60 * 86400000).toISOString(),
    notify: true,
  };

  const settings = {
    orgName: 'Cool It Events',
    city: 'Liverpool',
    competitorFeePct: 10,
    processorFeePct: 1.5,
    processorFeeFixed: 0.2,
  };

  return {
    ...seedReps(now, history),
    notifications: seedNotifications(now),
    inbox: [],
    account: null, // set when the person creates an account or signs in
    welcomeSeen: false,
    version: 2,
    seededAt: now.toISOString(),
    settings, venues: VENUES, events, history, tickets, vouchers: [],
    staff, shifts, partners, loyalty, user,
    session: { role: 'customer', staffId: null },
    scanLog: [],
  };
}

const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeCode(r = Math.random) {
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPH[Math.floor(r() * ALPH.length)];
  return s;
}

/** Push notification settings and a few past sends so the history has something in it. */
export function seedNotifications(now = new Date()) {
  const ago = (days, hour = 18) => { const d = new Date(now); d.setDate(d.getDate() - days); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
  const past = [
    ['Halloween tickets are live', 'Space Saturdays Halloween Takeover: first release £4. Be quick.', '/', 'all', 'Everyone with notifications on', 2790, 0.31, 20, null],
    ['Final release for MODA', 'Under 100 left at £3 before it goes to door price.', '/', 'all', 'Everyone with notifications on', 2812, 0.27, 7, null],
    ['Doors open in 30 mins', 'SKINT Tuesdays at Peacock & Moloko. Your ticket works offline.', '/tickets', 'event', 'Ticket holders · SKINT Tuesdays', 512, 0.44, 6, 'doorsOpen'],
    ['£3 slice + can tonight', 'Show your Cool It ticket at Slice Republic, 4 min from Bassment.', '/', 'all', 'Everyone with notifications on', 2830, 0.19, 4, null],
    ['One more night to free entry', 'Your next night in unlocks free entry.', '/rewards', 'me', 'Customers 1 stamp away', 46, 0.52, 2, 'almostFree'],
  ];
  return {
    optedIn: 2847,
    automations: { doorsOpen: true, lowStock: true, almostFree: true, freeUnlocked: true, shiftReminder: false },
    fired: {},
    sent: past.map(([title, body, url, audience, audienceLabel, recipients, openRate, days, auto], i) => ({
      id: `nt-seed-${i}`, title, body, url, audience, audienceLabel, recipients, openRate, auto,
      status: 'sent', createdAt: ago(days), sendAt: ago(days), sentAt: ago(days), deviceOpens: 0,
    })).reverse(),
  };
}

/**
 * Reps (promoters with personal ticket links) and their past sales, so the dashboard has history.
 * Commission is saved on each sale at the rate that applied then.
 */
export function seedReps(now = new Date(), history = []) {
  const r = rng(4242);
  const reps = [
    { staffId: 'st-4', code: 'MEGAN', active: true, rate: null, createdAt: new Date(now - 70 * 86400000).toISOString() },
    { staffId: 'st-8', code: 'LUCY', active: true, rate: { type: 'perTicket', value: 0.5 }, createdAt: new Date(now - 50 * 86400000).toISOString() },
    { staffId: 'st-2', code: 'PRIYA', active: false, rate: null, createdAt: new Date(now - 90 * 86400000).toISOString() },
  ];
  const settings = { enabled: true, type: 'percent', value: 10, linkDays: 7, onlyCheckedIn: false };
  const sales = [];
  const recent = history.filter((h) => now - new Date(h.start) < 35 * 86400000);
  for (const h of recent) {
    for (const rep of reps) {
      const n = rep.staffId === 'st-4' ? 4 + Math.floor(r() * 6) : rep.staffId === 'st-8' ? 2 + Math.floor(r() * 5) : Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        const tier = h.tiers[Math.min(h.tiers.length - 1, Math.floor(r() * h.tiers.length))] || { name: 'Ticket', price: 3 };
        const qty = r() < 0.7 ? 1 : 2 + Math.floor(r() * 2);
        const gross = tier.price * qty;
        const rate = rep.rate || settings;
        const commission = Math.round(Math.min(gross, rate.type === 'percent' ? gross * rate.value / 100 : rate.value * qty) * 100) / 100;
        const at = new Date(new Date(h.start).getTime() - (1 + r() * 5) * 86400000);
        sales.push({
          id: `rs-${h.id}-${rep.code}-${i}`, staffId: rep.staffId, code: rep.code, eventId: h.id, eventTitle: h.title, start: h.start,
          tierName: tier.name, qty, price: tier.price, gross, commission, checkedIn: Math.max(0, qty - (r() < 0.15 ? 1 : 0)),
          at: at.toISOString(), ticketIds: [],
        });
      }
    }
  }
  sales.sort((a, b) => new Date(b.at) - new Date(a.at));
  // Earlier weeks have already been paid out.
  const payouts = reps.filter((x) => x.staffId !== 'st-2').map((rep) => {
    const old = sales.filter((x) => x.staffId === rep.staffId && now - new Date(x.at) > 14 * 86400000);
    return { id: `rp-${rep.code}`, staffId: rep.staffId, amount: Math.round(old.reduce((a, x) => a + x.commission, 0) * 100) / 100, at: new Date(now - 10 * 86400000).toISOString(), note: 'Paid by bank transfer' };
  }).filter((p) => p.amount > 0);
  return { reps, repSettings: settings, repSales: sales, repPayouts: payouts, repRef: null };
}
