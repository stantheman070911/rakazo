# App icon source

`Rakazo.icon` is the editable source, made in Apple's Icon Composer (Xcode 26 or newer). The
orange foreground keeps its original lighting, sits 90 points below center, and uses the system
dark background.

Run `pnpm --filter @rakazo/ui-tokens export:brand` after changing it to refresh the web favicons
and install icons. They use the same orange foreground with the shared dark background and a
rounded mask for small browser marks.

## Alternate app icons

`app-icons/` holds the 512-pixel opaque squares people can pick as the app's icon in settings,
named by their id in `APP_ICONS` (`packages/contracts/src/clients/app-icons.ts`). The default is
the primary icon above. Run `pnpm --filter @rakazo/ui-tokens export:app-icons` after adding or
changing one: it writes the desktop Dock and taskbar files, the 180-pixel mobile images the iOS
build resizes into its alternate icon sets, and the web picker thumbnails.

## Animated vector avatars

The animated Rakazo avatar uses SVG paths and gradients in the shared
`logo-avatar-art.ts` definition. Its contour is sampled from this canonical
source's alpha silhouette. The hands and lighting are simplified vector shapes;
the original photographic skin grain is intentionally not reproduced. No raster
body is embedded or loaded by the vector renderer. The canonical icon and its
platform exports remain unchanged.
