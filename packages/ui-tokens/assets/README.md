# App icon source

`Rakazo.icon` is the editable source, made in Apple's Icon Composer (Xcode 26 or newer). The
orange foreground keeps its original lighting, sits 90 points below center, and uses the system
dark background.

Run `pnpm --filter @rakazo/ui-tokens export:brand` after changing it to refresh the web favicons
and install icons. They use the same orange foreground with the shared dark background and a
rounded mask for small browser marks.

## Animated vector avatars

The animated Rakazo avatar uses SVG paths and gradients in the shared
`logo-avatar-art.ts` definition. Its contour is sampled from this canonical
source's alpha silhouette. The hands and lighting are simplified vector shapes;
the original photographic skin grain is intentionally not reproduced. No raster
body is embedded or loaded by the vector renderer. The canonical icon and its
platform exports remain unchanged.
