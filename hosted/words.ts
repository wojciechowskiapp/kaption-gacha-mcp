export type Destination = { kind?: string; label: string; href: string; terms?: string };
export type ToolGame = {
  id: string; hub: string; name: string; short: string; icon: string | null; links: Destination[];
};

export const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/ł/g, 'l').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const currentGame = (games: ToolGame[], path: string) =>
  games.find(g => path.split('/').includes(g.hub))?.id;

export function filterGames(games: ToolGame[], query: string, scope: 'tools' | 'index' = 'tools'): ToolGame[] {
  const tokens = fold(query).split(' ').filter(Boolean);
  if (!tokens.length) return games;
  return games.flatMap(game => {
    const initials = game.name.match(/\p{Lu}/gu)?.join('');
    const prefix = fold([game.name, game.short, game.id, initials].join(' '));
    const remaining = tokens.filter(token => !prefix.includes(token));
    // A game name alone shows every tool, but only independently matching profiles and articles.
    const required = scope === 'index' && !remaining.length ? tokens : remaining;
    const links = game.links.filter(link => {
      const field = fold([link.label, link.terms].join(' '));
      return required.every(token => field.includes(token));
    });
    return links.length ? [{ ...game, links }] : [];
  });
}
