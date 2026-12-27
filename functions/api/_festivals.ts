// Server-side festival wording for the AI prompts. The client only sends a
// festival id and a preset id, so it cannot turn the endpoint into a
// general-purpose image proxy.

interface Look {
  /** "a big-budget 3D animated <movie> movie" */
  movie: string
  /** outfit for the 3D movie-star look */
  outfit: string
  /** small accessory for the anime look */
  accessory: string
  /** the festival costume preset */
  costume: string
  /** soft background behind the 3D star */
  backdrop: string
  /** wording for AI scene backgrounds */
  scene: string
}

export const FESTIVAL_LOOKS: Record<string, Look> = {
  christmas: {
    movie: 'Christmas',
    outfit: 'a fluffy red Santa hat with a white pom-pom and a cosy red-and-white Nordic knit Christmas sweater',
    accessory: 'a small Santa hat',
    costume: 'Santa Claus: red suit with white fur trim, Santa hat and a big fluffy white beard',
    backdrop: 'a few out-of-focus golden lights',
    scene: 'Christmas',
  },
  newyear: {
    movie: 'New Year’s Eve party',
    outfit: 'a glamorous sparkly gold sequin party outfit and a shiny gold party crown, holding a glass of sparkling cider',
    accessory: 'a shiny gold party hat',
    costume: 'a glamorous New Year’s Eve party look: sparkling gold sequin outfit, gold tiara or bow tie, confetti and glitter around',
    backdrop: 'gold glitter bokeh and soft fireworks glow',
    scene: 'New Year’s Eve',
  },
  cny: {
    movie: 'Chinese New Year',
    outfit: 'a festive red silk Tang-style jacket with gold embroidery, holding a red envelope',
    accessory: 'a red flower hair clip',
    costume: 'the Chinese God of Fortune (Caishen): rich red and gold embroidered robes, a traditional golden official hat, holding a gold ingot, joyful smile',
    backdrop: 'warm red lantern bokeh',
    scene: 'Chinese New Year (Lunar New Year)',
  },
  valentine: {
    movie: 'romantic Valentine’s Day',
    outfit: 'a cosy pink knit sweater, holding a red heart-shaped balloon',
    accessory: 'a heart headband',
    costume: 'a cute Cupid: white outfit with small feathered wings, a golden heart-tipped bow, floating hearts',
    backdrop: 'soft pink heart-shaped bokeh',
    scene: 'Valentine’s Day',
  },
  easter: {
    movie: 'Easter spring',
    outfit: 'a pastel spring outfit and a fluffy bunny-ear headband, holding a painted Easter egg',
    accessory: 'bunny ears',
    costume: 'a cuddly Easter Bunny costume: soft white bunny ears, fluffy pastel outfit, holding a basket of painted eggs',
    backdrop: 'pastel spring blossom bokeh',
    scene: 'Easter spring',
  },
  mothers: {
    movie: 'heart-warming family',
    outfit: 'an elegant floral outfit, holding a bouquet of pink peonies',
    accessory: 'a flower crown',
    costume: 'a flower queen: a crown of fresh flowers, flowing floral dress, holding a bouquet',
    backdrop: 'soft pink and gold floral bokeh',
    scene: 'Mother’s Day',
  },
  fathers: {
    movie: 'heart-warming family adventure',
    outfit: 'a smart casual shirt with a "best dad" style medal (no text), confident happy smile',
    accessory: 'cool sunglasses',
    costume: 'a friendly superhero dad: a blue super suit with a cape and a shiny gold star emblem (no letters)',
    backdrop: 'warm golden-hour bokeh',
    scene: 'Father’s Day',
  },
  midautumn: {
    movie: 'Mid-Autumn Festival',
    outfit: 'an elegant silk outfit, holding a glowing rabbit-shaped lantern',
    accessory: 'a moon hair pin',
    costume: 'the Moon Goddess Chang’e: flowing pale silk robes with ribbons, holding a jade rabbit, glowing full moon behind',
    backdrop: 'a huge soft golden full moon glow',
    scene: 'Mid-Autumn Festival under the full moon',
  },
  halloween: {
    movie: 'friendly Halloween',
    outfit: 'a cute friendly witch or wizard costume with a pointy hat, holding a glowing jack-o’-lantern',
    accessory: 'a small witch hat',
    costume: 'a friendly witch or wizard: purple and black robes, a pointy hat with a gold buckle, a glowing pumpkin lantern, playful not scary',
    backdrop: 'purple and orange glow',
    scene: 'cute, friendly Halloween',
  },
  diwali: {
    movie: 'Diwali',
    outfit: 'festive Indian clothes in rich jewel colours with gold embroidery, holding a glowing diya lamp',
    accessory: 'a golden bindi and flowers',
    costume: 'a festive royal look for Diwali: richly embroidered silk outfit in jewel colours, gold jewellery, holding a glowing diya, marigold garlands',
    backdrop: 'warm golden diya-light bokeh',
    scene: 'Diwali, the festival of lights',
  },
  thanksgiving: {
    movie: 'cosy autumn family',
    outfit: 'a cosy orange knit sweater and a scarf, autumn leaves around',
    accessory: 'an autumn leaf crown',
    costume: 'a harvest look: a cosy plaid outfit with a crown of autumn leaves, holding a small pumpkin pie',
    backdrop: 'warm autumn amber bokeh',
    scene: 'Thanksgiving autumn harvest',
  },
  birthday: {
    movie: 'birthday party',
    outfit: 'a colourful party outfit and a sparkly party hat, holding a birthday cupcake with a candle',
    accessory: 'a party hat',
    costume: 'the star of a birthday party: a sparkly party hat, a glittery outfit, streamers and balloons around',
    backdrop: 'colourful balloon bokeh',
    scene: 'birthday party',
  },
}

export const lookOf = (id: unknown): Look => FESTIVAL_LOOKS[String(id)] ?? FESTIVAL_LOOKS.christmas
