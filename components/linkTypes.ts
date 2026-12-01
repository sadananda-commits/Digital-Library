export type BookLink = { id: string; location: string; x: number | null; y: number | null; label: string; url: string };
export type LinkProps = {
  links?: BookLink[]; placing?: boolean;
  onPlace?: (page: number, x: number, y: number) => void;
  onLinkClick?: (l: BookLink) => void;
  onPlaceLink?: () => void; onLinks?: () => void;
};
