// Einkauf der Bots. Zuerst entscheidet das Team, wie viel ausgegeben wird, dann kauft jeder für sich.
import { WEAPONS, GEAR } from '../core/weapons.js';
import { RULES } from '../core/const.js';

const RIFLE = { a: 'kr762', d: 'wr556' }, CHEAP_RIFLE = { a: 'kr545', d: 'wr223' };
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// 'voll'   Gewehr, Weste, Helm        'halb'  MP oder billiges Gewehr mit Weste
// 'pistole' erste Runde                'sparen' nur das Nötigste, damit es nächste Runde reicht
export function teamBudget(money, { round, half, lastChance }) {
  const avg = money.reduce((a, b) => a + b, 0) / Math.max(1, money.length);
  if (round === 1 || round === half + 1) return 'pistole';
  if (avg >= 3900) return 'voll';
  if (lastChance || avg >= 2400) return 'halb';
  // Lohnt sich Sparen? Mit dem Trostgeld der nächsten Runde müsste ein Gewehr drin sein.
  return avg + RULES.lossBase + RULES.lossStep >= 3700 ? 'sparen' : avg > 1700 ? 'halb' : 'sparen';
}

// Einkaufsliste eines Bots in der richtigen Reihenfolge
export function shoppingList(p, budget) {
  const list = [], inv = p.inv, team = p.team;
  let money = p.money;
  const want = (item) => { const price = (WEAPONS[item] || GEAR[item]).price; if (money >= price) { money -= price; list.push(item); return true; } return false; };
  const armor = () => { if (inv.armor < 60 || !inv.helmet) { if (!want('vesthelm') && inv.armor < 60) want('vest'); } };
  if (budget === 'pistole') {
    if (Math.random() < 0.6) want('vest'); else want(pick(['komp357', 'stapler50']));
    if (team === 'd' && money >= 400 && Math.random() < 0.4) want('kit');
    return list;
  }
  if (budget === 'sparen') {
    if (!inv[1] && money > 1200 && Math.random() < 0.35) want(pick(['komp357', 'stapler50']));
    return list;
  }
  const weak = !inv[1] || (budget === 'voll' && WEAPONS[inv[1].id].price < 1700);
  if (weak && budget === 'voll') {
    if (money > 6200 && Math.random() < 0.18) want('hochregal338');
    else if (!(money >= WEAPONS[RIFLE[team]].price + 650 && want(RIFLE[team]))) want(money >= 2500 ? CHEAP_RIFLE[team] : 'takt7');
  } else if (weak) want(money >= WEAPONS[CHEAP_RIFLE[team]].price + 1000 ? CHEAP_RIFLE[team] : pick(money >= 2200 ? ['takt7', 'takt7', 'schuett12', 'rolli10'] : ['rolli10', 'knacker']));
  armor();
  if (team === 'd' && !inv.kit && money > 700) want('kit');
  return list;
}
