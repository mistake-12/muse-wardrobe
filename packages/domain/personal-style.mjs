// Only these user-editable fields are replaced together. Dream, quiz and
// evidence reports share the profile but do not own these settings.
const fields = [
  'default_scene',
  'body_focus',
  'city',
  'climate',
  'usual_temp_c',
  'thermal_preference',
  'budget_max_fen',
];

export function replaceStyling(previous, next) {
  const result = { ...previous };
  for (const key of fields) {
    delete result[key];
    if (Object.hasOwn(next, key)) result[key] = next[key];
  }
  if (result.city) result.city = result.city.trim();
  if (!result.city) delete result.city;
  if (!result.body_focus?.length) delete result.body_focus;
  return result;
}

export function personalBudget(profile, requested) {
  const cap = profile?.base_profile?.budget_max_fen;
  if (cap == null) return requested;
  return requested == null ? cap : Math.min(cap, requested);
}

// A trip or an actual forecast overrides the usual environment. Never
// substitute a home temperature for an explicitly different destination.
export function personalWeather(base = {}, weather = {}) {
  const city = weather?.city ?? base.city;
  const away = Boolean(weather?.city && weather.city !== base.city);
  if (
    away ||
    weather?.temp_min_c != null ||
    weather?.temp_max_c != null ||
    base.usual_temp_c == null
  )
    return { ...weather, city };
  return { ...weather, city, temp_min_c: base.usual_temp_c, temp_max_c: base.usual_temp_c };
}

const scenes = {
  daily: ['日常', /休闲|棉|针织|牛仔|运动鞋/],
  commute: ['通勤', /通勤|西装|西裤|衬衫|乐福|直筒/],
  meeting: ['会议', /西装|西裤|衬衫|正装|皮鞋|乐福/],
  weekend: ['周末', /牛仔|休闲|帆布|卫衣|运动鞋/],
  date: ['约会', /裙|针织|丝绸|真丝|柔软/],
  travel: ['旅行', /轻便|透气|速干|防风|运动鞋|双肩/],
};
const fit = {
  petite: ['高腰或短款，抬高腰线', /短款|九分|高腰|cropped/],
  tall: ['长款或全长裤，保留衣长', /长款|长裤|全长|加长/],
  shoulders: ['肩背有余量的剪裁', /落肩|插肩|宽松|蝙蝠袖|oversized/],
  waist: ['腰腹舒适的弹性面料', /弹力|松紧|抽绳|宽松|弹性/],
  hips: ['胯腿有余量的下装', /直筒|阔腿|宽松|伞裙|a字/],
};
const climates = {
  humid: ['透气快干的面料', /透气|亚麻|速干|棉麻|轻薄/],
  rainy: ['防泼水单品', /防水|防泼水|雨靴|速干/],
  dry: ['柔软亲肤的面料', /纯棉|亲肤|真丝|棉质/],
  windy: ['防风外层', /防风|风衣|冲锋衣|夹克/],
};

// Use only cut descriptors. A preference does not imply any body measurement.
export function cutScore(item, preference) {
  if (!['coat', 'top', 'bottom'].includes(item.category ?? item.slot)) return 0;
  const pattern = {
    slim: /修身|贴身|紧身|slim/i,
    fitted: /合身|正肩|标准版|fitted/i,
    regular: /常规|直筒|标准版|regular/i,
    relaxed: /宽松|阔腿|落肩|松紧|relaxed/i,
    oversized: /廓形|超宽松|oversized/i,
  }[preference];
  const text = [item.name, item.garment_kind, item.fit_notes, item.tags].join(' ');
  return pattern instanceof RegExp && pattern.test(text) ? 4 : 0;
}

// Prepare once per ranking. Keep observed Celsius and perceived comfort
// separate, so a personal preference never changes the displayed weather.
export function stylingRules(base = {}, scene, weather) {
  const place = personalWeather(base, weather);
  const local = !weather?.city || weather.city === base.city;
  const low = place.temp_min_c ?? place.temp_max_c;
  const high = place.temp_max_c ?? low;
  const warm = low <= (base.thermal_preference === 'cold_sensitive' ? 18 : 10);
  const cool = high >= (base.thermal_preference === 'heat_sensitive' ? 23 : 27);
  const focus = (base.body_focus ?? []).filter((key) => Object.hasOwn(fit, key));
  const occasion = base.default_scene ? scenes[scene ?? base.default_scene] : undefined;
  const climate = local ? climates[base.climate] : undefined;
  const advice = [
    ...focus.map((key) => fit[key][0]),
    climate?.[0],
    warm && '保暖外层',
    cool && '轻薄透气的单品',
  ].filter(Boolean);
  function score(item) {
    const text = [
      item.name,
      item.title,
      item.material,
      item.garment_kind,
      item.fit_notes,
      item.style,
      item.tags,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    const slot = item.slot ?? item.category;
    let value = 0;
    if (occasion?.[1].test(text)) value += 3;
    if (climate?.[1].test(text)) value += 4;
    if (['top', 'bottom', 'coat'].includes(slot)) {
      for (const key of focus) {
        if (key === 'shoulders' && slot === 'bottom') continue;
        if (key === 'hips' && slot !== 'bottom') continue;
        if (fit[key][1].test(text)) value += 5;
      }
    }
    if (warm && /保暖|抓绒|羽绒|羊毛|加厚|羊绒|wool/.test(text)) value += 7;
    if (cool && /亚麻|速干|透气|薄款|轻薄|短袖|linen/.test(text)) value += 7;
    if (cool && !warm && /羽绒|羊毛|加厚|抓绒/.test(text)) value -= 15;
    return value;
  }
  return { score, warm, cool, advice, sceneLabel: occasion?.[0] };
}

// Send only actionable preferences to the stylist. City and body profile
// fields stay out of the prompt, and are never appended to a product query.
export function stylistHints(base) {
  if (!base || !fields.some((k) => base[k] != null)) return undefined;
  const rules = stylingRules(base);
  return {
    usual_scene: rules.sceneLabel,
    usual_temp_c: base.usual_temp_c,
    comfort: base.thermal_preference,
    prefer: rules.advice,
    max_added_budget_fen: base.budget_max_fen,
  };
}
