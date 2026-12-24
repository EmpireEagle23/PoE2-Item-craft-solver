import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT, '.cache', 'poe2-raw');
const OUT_FILE = path.join(ROOT, 'src', 'data', 'poe2Compiled.json');

const RAW_URLS = {
  'base_items.json': 'https://raw.githubusercontent.com/repoe-fork/poe2/master/data/base_items.json',
  'mods.json': 'https://raw.githubusercontent.com/repoe-fork/poe2/master/data/mods.json',
  'mods_by_base.json': 'https://raw.githubusercontent.com/repoe-fork/poe2/master/data/mods_by_base.json',
  'version.txt': 'https://raw.githubusercontent.com/repoe-fork/poe2/master/version.txt',
};

const CRAFTABLE_CLASSES = [
  { mbbKey: 'Bows', group: '2H Weapons', label: 'Bows' },
  { mbbKey: 'Crossbows', group: '2H Weapons', label: 'Crossbows' },
  { mbbKey: 'Staves', group: '2H Weapons', label: 'Staves' },
  { mbbKey: 'Quarterstaves', group: '2H Weapons', label: 'Quarterstaves' },
  { mbbKey: 'Two Hand Maces', group: '2H Weapons', label: 'Two Hand Maces' },
  { mbbKey: 'Two Hand Swords', group: '2H Weapons', label: 'Two Hand Swords' },
  { mbbKey: 'Two Hand Axes', group: '2H Weapons', label: 'Two Hand Axes' },
  { mbbKey: 'Talismans', group: '2H Weapons', label: 'Talismans' },

  { mbbKey: 'Wands', group: '1H Weapons', label: 'Wands' },
  { mbbKey: 'Sceptres', group: '1H Weapons', label: 'Sceptres' },
  { mbbKey: 'One Hand Maces', group: '1H Weapons', label: 'One Hand Maces' },
  { mbbKey: 'Spears', group: '1H Weapons', label: 'Spears' },
  { mbbKey: 'One Hand Swords', group: '1H Weapons', label: 'One Hand Swords' },
  { mbbKey: 'One Hand Axes', group: '1H Weapons', label: 'One Hand Axes' },
  { mbbKey: 'Daggers', group: '1H Weapons', label: 'Daggers' },
  { mbbKey: 'Claws', group: '1H Weapons', label: 'Claws' },
  { mbbKey: 'Flails', group: '1H Weapons', label: 'Flails' },

  { mbbKey: 'Quivers', group: 'Off-Hand', label: 'Quivers' },
  { mbbKey: 'Foci', group: 'Off-Hand', label: 'Foci' },
  { mbbKey: 'Tower Shields', group: 'Off-Hand', label: 'Tower Shields' },
  { mbbKey: 'Targes', group: 'Off-Hand', label: 'Targes' },
  { mbbKey: 'Crest Shields', group: 'Off-Hand', label: 'Crest Shields' },
  { mbbKey: 'Bucklers', group: 'Off-Hand', label: 'Bucklers' },

  { mbbKey: 'Body Armours', group: 'Armour', label: 'Body Armours' },
  { mbbKey: 'Helmets', group: 'Armour', label: 'Helmets' },
  { mbbKey: 'Gloves', group: 'Armour', label: 'Gloves' },
  { mbbKey: 'Boots', group: 'Armour', label: 'Boots' },

  { mbbKey: 'Amulets', group: 'Jewellery & Jewels', label: 'Amulets' },
  { mbbKey: 'Rings', group: 'Jewellery & Jewels', label: 'Rings' },
  { mbbKey: 'Belts', group: 'Jewellery & Jewels', label: 'Belts' },
  { mbbKey: 'Jewels', group: 'Jewellery & Jewels', label: 'Jewels' },
];

async function ensureRawFiles() {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  for (const [file, url] of Object.entries(RAW_URLS)) {
    const dest = path.join(RAW_DIR, file);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) continue;
    console.log(`Downloading ${file}...`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed ${url}: ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(dest, buf);
  }
}

function cleanModText(raw) {
  if (!raw) return '';
  return raw
    .replace(/\[([^|\]]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/\s*\n\s*/g, ', ')
    .trim();
}

function buildGroupLabel(sampleText) {
  return sampleText
    .replace(/\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)/g, '#')
    .replace(/(?<![a-zA-Z])\d+(?:\.\d+)?(?=%|\s|$)/g, '#')
    .replace(/\+\s*#/g, '+#')
    .replace(/#\s*%/g, '#%')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortenLabel(label) {
  return label
    .replace(/\+#\s*to Level of all /g, '+Lvl ')
    .replace(/increased /g, '')
    .replace(/to maximum /g, 'Max ')
    .replace(/to Level of all /g, '+Lvl ')
    .replace(/Resistances?/g, 'Res')
    .replace(/Critical Hit Chance/g, 'Crit Chance')
    .replace(/Critical Damage Bonus/g, 'Crit Dmg')
    .replace(/Movement Speed/g, 'Move Speed')
    .replace(/Energy Shield/g, 'ES')
    .replace(/Accuracy Rating/g, 'Accuracy')
    .replace(/Physical Damage/g, 'Phys Dmg')
    .replace(/Elemental Damage/g, 'Ele Dmg')
    .replace(/Attack Speed/g, 'Atk Spd')
    .replace(/Cast Speed/g, 'Cast Spd')
    .slice(0, 36);
}

function estimateBaseWeight(familyKey, cleanText, reqLevel) {
  const f = familyKey.toLowerCase();
  const t = cleanText.toLowerCase();

  let base = 460;
  if (
    f.includes('skillgemlevel') ||
    f.includes('additionalarrow') ||
    f.includes('spirit') ||
    t.includes('additional arrow') ||
    t.includes('level of all') ||
    t.includes('to spirit')
  ) {
    base = 95;
  } else if (
    f.includes('localphysicaldamagepercent') ||
    f.includes('movementspeed') ||
    f.includes('movementvelocity') ||
    t.includes('movement speed')
  ) {
    base = 220;
  } else if (
    f.includes('chaosres') ||
    f.includes('allattributes') ||
    f.includes('critical') ||
    f.includes('attackspeed') ||
    f.includes('castspeed') ||
    f.includes('spelldamage') ||
    f.includes('extradamage') ||
    f.includes('rarity')
  ) {
    base = 290;
  } else if (
    f.includes('attributerequirements') ||
    f.includes('lightradius') ||
    f.includes('stun') ||
    f.includes('thorns') ||
    f.includes('gainedfromenemydeath') ||
    f.includes('gainpertarget') ||
    f.includes('liferegen') ||
    f.includes('accuracy') ||
    f.includes('flask')
  ) {
    base = 880;
  }

  const lvlFactor = Math.max(0.24, 1 - (reqLevel / 100) * 0.68);
  return Math.max(20, Math.round(base * lvlFactor));
}

function inferEssenceFamily(tags, cleanText, familyKey) {
  const s = `${tags.join(' ')} ${cleanText} ${familyKey}`.toLowerCase();
  if (s.includes('gem') || s.includes('caster') || s.includes('spell')) {
    return s.includes('attack') || s.includes('projectile') ? 'essence_battle' : 'essence_sorcery';
  }
  if (s.includes('speed') || s.includes('movement')) return 'essence_haste';
  if (s.includes('critical')) return 'essence_seeking';
  if (s.includes('maximum life') && !s.includes('mana')) return 'essence_body';
  if (s.includes('maximum mana') || s.includes('energy shield')) return 'essence_mind';
  if (s.includes('chaos')) return 'essence_ruin';
  if (s.includes('fire resistance') || s.includes('cold resistance') || s.includes('lightning resistance')) {
    return 'essence_insulation';
  }
  if (s.includes('physical') || s.includes('attack')) return 'essence_battle';
  if (s.includes('armour') || s.includes('evasion') || s.includes('defences')) return 'essence_mind';
  if (s.includes('strength') || s.includes('dexterity') || s.includes('intelligence') || s.includes('attribute')) {
    return 'essence_alacrity';
  }
  return undefined;
}

function normalizeTags(implicitTags, cleanText) {
  const out = new Set();
  const mapTag = (raw) => {
    const t = raw.toLowerCase();
    if (t.includes('physical')) out.add('physical');
    if (t.includes('elemental')) out.add('elemental');
    if (t.includes('fire')) out.add('fire');
    if (t.includes('cold')) out.add('cold');
    if (t.includes('lightning')) out.add('lightning');
    if (t.includes('chaos')) out.add('chaos');
    if (t.includes('caster') || t.includes('spell')) out.add('caster');
    if (t.includes('attack')) out.add('attack');
    if (t.includes('speed')) out.add('speed');
    if (t.includes('critical')) out.add('crit');
    if (t.includes('life')) out.add('life');
    if (t.includes('defences') || t.includes('armour') || t.includes('evasion') || t.includes('energy_shield')) out.add('defences');
    if (t.includes('mana')) out.add('mana');
    if (t.includes('attribute')) out.add('attribute');
    if (t.includes('resistance')) out.add('resistance');
    if (t.includes('gem')) out.add('gem');
  };
  for (const t of implicitTags || []) mapTag(t);
  const txt = cleanText.toLowerCase();
  if (txt.includes('spirit')) out.add('spirit');
  if (txt.includes('movement speed')) out.add('movement');
  if (txt.includes('level of all')) out.add('gem');
  return Array.from(out);
}

function buildItemPropertiesSummary(props) {
  if (!props) return undefined;
  const parts = [];
  if (props.physical_damage_min && props.physical_damage_max) {
    parts.push(`${props.physical_damage_min}-${props.physical_damage_max} Phys`);
  }
  if (props.attack_time) {
    parts.push(`${(1000 / props.attack_time).toFixed(2)} APS`);
  }
  if (props.critical_strike_chance) {
    parts.push(`${(props.critical_strike_chance / 100).toFixed(1)}% Crit`);
  }
  if (props.armour) parts.push(`${props.armour} AR`);
  if (props.evasion) parts.push(`${props.evasion} EV`);
  if (props.energy_shield) parts.push(`${props.energy_shield} ES`);
  if (props.block) parts.push(`${props.block}% Block`);
  return parts.length > 0 ? parts.join(' • ') : undefined;
}

function estimateBaseCost(dropLevel, itemClass) {
  if (dropLevel >= 78) return itemClass === 'Amulets' || itemClass === 'Bows' ? 12 : 6;
  if (dropLevel >= 65) return 3;
  return 1;
}

async function run() {
  await ensureRawFiles();
  console.log('Loading raw RePoE PoE2 JSONs...');
  const baseItems = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'base_items.json'), 'utf8'));
  const mods = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'mods.json'), 'utf8'));
  const mbb = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'mods_by_base.json'), 'utf8'));
  const version = fs.existsSync(path.join(RAW_DIR, 'version.txt'))
    ? fs.readFileSync(path.join(RAW_DIR, 'version.txt'), 'utf8').trim()
    : 'poe2';

  // Index real desecrated families by item tags
  const desecratedByTag = new Map();
  for (const [modId, m] of Object.entries(mods)) {
    if (m.domain !== 'desecrated' || (m.generation_type !== 'prefix' && m.generation_type !== 'suffix')) {
      continue;
    }
    if (/^Map|^AbyssMap/i.test(modId)) continue;
    const clean = cleanModText(m.text);
    if (!clean) continue;
    for (const sw of m.spawn_weights || []) {
      if (sw.weight > 0) {
        if (!desecratedByTag.has(sw.tag)) desecratedByTag.set(sw.tag, []);
        desecratedByTag.get(sw.tag).push({ modId, mod: m, clean });
      }
    }
  }

  const classes = [];
  const pools = {};
  const bases = [];
  const modGroups = {};

  // Deduplication caches!
  const modGroupBySig = new Map();
  const poolBySig = new Map();
  let groupCounter = 0;
  let poolCounter = 0;

  const getOrCreateModGroup = (side, familyKey, modIds, isDesecratedPool = false, allowedDomains = ['item']) => {
    const validIds = modIds.filter((mid) => {
      const m = mods[mid];
      return m && (isDesecratedPool ? m.domain === 'desecrated' : allowedDomains.includes(m.domain)) && cleanModText(m.text);
    });
    if (validIds.length === 0) return null;

    const sig = `${side}|${familyKey}|${validIds.slice().sort().join(',')}`;
    const cached = modGroupBySig.get(sig);
    if (cached) return cached;

    const tierObjs = [];
    let sampleClean = '';
    let sampleTags = [];

    for (const mid of validIds) {
      const m = mods[mid];
      const clean = cleanModText(m.text);
      sampleClean = clean;
      sampleTags = m.implicit_tags || [];
      tierObjs.push({
        name: m.name || mid,
        ilvlReq: m.required_level ?? 1,
        weight: estimateBaseWeight(familyKey, clean, m.required_level ?? 1),
        text: clean,
      });
    }

    tierObjs.sort((a, b) => b.ilvlReq - a.ilvlReq);
    const tiers = tierObjs.map((t, idx) => ({
      tier: idx + 1,
      name: t.name,
      ilvlReq: t.ilvlReq,
      weight: t.weight,
      text: t.text,
    }));

    const label = buildGroupLabel(sampleClean);
    const tags = normalizeTags(sampleTags, sampleClean);
    const essenceFamily = isDesecratedPool ? undefined : inferEssenceFamily(tags, sampleClean, familyKey);
    const desecratedAvailable =
      isDesecratedPool ||
      (tiers.length >= 2 &&
        !familyKey.toLowerCase().includes('attributerequirements') &&
        !familyKey.toLowerCase().includes('lightradius'));

    const gid = `g${groupCounter++}`;
    modGroups[gid] = {
      id: gid,
      familyKey,
      label,
      shortLabel: shortenLabel(label),
      side,
      tags,
      essenceFamily,
      greaterEssenceTier: essenceFamily ? Math.min(2, tiers.length) : undefined,
      perfectEssenceTier: essenceFamily ? 1 : undefined,
      desecratedAvailable,
      desecratedWeight: desecratedAvailable ? 360 : undefined,
      desecratedExclusive: isDesecratedPool || undefined,
      tiers,
    };
    modGroupBySig.set(sig, gid);
    return gid;
  };

  for (const clsDef of CRAFTABLE_CLASSES) {
    const classPools = mbb[clsDef.mbbKey];
    if (!classPools) continue;

    let classBaseCount = 0;
    const seenNames = new Map();

    for (const [tagKey, poolData] of Object.entries(classPools)) {
      if (tagKey.includes('not_for_sale') || tagKey.includes('demigods')) continue;

      const allowedBaseDomains = clsDef.mbbKey === 'Jewels' ? ['item', 'misc'] : ['item'];
      const validBaseIds = (poolData.bases || []).filter((bId) => {
        const b = baseItems[bId];
        return b && b.release_state === 'released' && allowedBaseDomains.includes(b.domain);
      });
      if (validBaseIds.length === 0) continue;

      const prefixGroupIds = [];
      const suffixGroupIds = [];

      for (const [famKey, tierMap] of Object.entries(poolData.mods?.prefix || {})) {
        const gid = getOrCreateModGroup('prefix', famKey, Object.keys(tierMap), false, allowedBaseDomains);
        if (gid) prefixGroupIds.push(gid);
      }
      for (const [famKey, tierMap] of Object.entries(poolData.mods?.suffix || {})) {
        const gid = getOrCreateModGroup('suffix', famKey, Object.keys(tierMap), false, allowedBaseDomains);
        if (gid) suffixGroupIds.push(gid);
      }

      // Attach matching desecrated-exclusive mods by base tags
      const tagList = tagKey.split(',').filter(Boolean);
      const desGroupsByFam = new Map();
      for (const tag of tagList) {
        for (const entry of desecratedByTag.get(tag) || []) {
          const fam = entry.mod.type || entry.mod.groups?.[0] || entry.modId;
          const k = `${entry.mod.generation_type}|${fam}`;
          if (!desGroupsByFam.has(k)) {
            desGroupsByFam.set(k, { side: entry.mod.generation_type, fam, ids: new Set() });
          }
          desGroupsByFam.get(k).ids.add(entry.modId);
        }
      }
      for (const { side, fam, ids } of desGroupsByFam.values()) {
        const gid = getOrCreateModGroup(side, `des_${fam}`, Array.from(ids), true);
        if (gid) {
          if (side === 'prefix') prefixGroupIds.push(gid);
          else suffixGroupIds.push(gid);
        }
      }

      if (prefixGroupIds.length === 0 && suffixGroupIds.length === 0) continue;

      const poolSig = `${prefixGroupIds.slice().sort().join(',')}|${suffixGroupIds.slice().sort().join(',')}`;
      let poolId = poolBySig.get(poolSig);
      if (!poolId) {
        poolId = `p${poolCounter++}`;
        pools[poolId] = {
          id: poolId,
          itemClass: clsDef.mbbKey,
          prefixGroupIds,
          suffixGroupIds,
        };
        poolBySig.set(poolSig, poolId);
      }

      for (const bId of validBaseIds) {
        const b = baseItems[bId];
        const existing = seenNames.get(b.name);
        if (existing && existing.dropLevel >= (b.drop_level ?? 1)) continue;

        const impTexts = (b.implicits || [])
          .map((impId) => cleanModText(mods[impId]?.text || ''))
          .filter(Boolean);

        const baseObj = {
          id: bId.replace(/^Metadata\/Items\//, '').replace(/\//g, '_').toLowerCase(),
          name: b.name,
          itemClass: clsDef.mbbKey,
          classGroup: clsDef.group,
          poolId,
          dropLevel: b.drop_level ?? 1,
          defaultIlvl: Math.max(82, b.drop_level ?? 82),
          defaultBaseCostExalt: estimateBaseCost(b.drop_level ?? 1, clsDef.mbbKey),
          implicit: impTexts.length > 0 ? impTexts.join('; ') : undefined,
          statsSummary: buildItemPropertiesSummary(b.properties),
        };

        seenNames.set(b.name, baseObj);
      }
    }

    const deduped = Array.from(seenNames.values()).sort(
      (a, b) => b.dropLevel - a.dropLevel || a.name.localeCompare(b.name)
    );

    for (const obj of deduped) {
      bases.push(obj);
      classBaseCount++;
    }

    if (classBaseCount > 0) {
      classes.push({
        id: clsDef.mbbKey,
        label: clsDef.label,
        group: clsDef.group,
        baseCount: classBaseCount,
      });
    }
  }

  const output = {
    version,
    generatedAt: new Date().toISOString(),
    classes,
    bases,
    pools,
    modGroups,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(output));
  const sizeKb = Math.round(fs.statSync(OUT_FILE).size / 1024);
  console.log(
    `Compiled PoE2 v${version}: ${classes.length} classes, ${bases.length} bases, ${Object.keys(pools).length} unique mod pools, ${Object.keys(modGroups).length} unique mod groups -> ${OUT_FILE} (${sizeKb} KB)`
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
