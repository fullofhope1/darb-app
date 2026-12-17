---
name: Darb Design System
colors:
  surface: '#fbf9f9'
  surface-dim: '#dbdad9'
  surface-bright: '#fbf9f9'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f5f3f3'
  surface-container: '#efeded'
  surface-container-high: '#e9e8e7'
  surface-container-highest: '#e3e2e2'
  on-surface: '#1b1c1c'
  on-surface-variant: '#404941'
  inverse-surface: '#303031'
  inverse-on-surface: '#f2f0f0'
  outline: '#707a70'
  outline-variant: '#bfc9be'
  surface-tint: '#1c6c3f'
  primary: '#00522a'
  on-primary: '#ffffff'
  primary-container: '#1b6b3e'
  on-primary-container: '#9ae9b0'
  inverse-primary: '#8ad7a0'
  secondary: '#7d5700'
  on-secondary: '#ffffff'
  secondary-container: '#ffc96a'
  on-secondary-container: '#775300'
  tertiary: '#772d38'
  on-tertiary: '#ffffff'
  tertiary-container: '#95444f'
  on-tertiary-container: '#ffcace'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#a5f4bb'
  primary-fixed-dim: '#8ad7a0'
  on-primary-fixed: '#00210e'
  on-primary-fixed-variant: '#00522b'
  secondary-fixed: '#ffdeaa'
  secondary-fixed-dim: '#f3be61'
  on-secondary-fixed: '#271900'
  on-secondary-fixed-variant: '#5f4100'
  tertiary-fixed: '#ffdadc'
  tertiary-fixed-dim: '#ffb2b9'
  on-tertiary-fixed: '#3f0210'
  on-tertiary-fixed-variant: '#782e39'
  background: '#fbf9f9'
  on-background: '#1b1c1c'
  surface-variant: '#e3e2e2'
typography:
  display-lg:
    fontFamily: Tajawal
    fontSize: 30px
    fontWeight: '700'
    lineHeight: 38px
  headline-md:
    fontFamily: Tajawal
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
  headline-sm:
    fontFamily: Tajawal
    fontSize: 20px
    fontWeight: '500'
    lineHeight: 28px
  body-lg:
    fontFamily: Tajawal
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: Tajawal
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  label-lg:
    fontFamily: Tajawal
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
  label-sm:
    fontFamily: Tajawal
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  base: 8px
  xs: 4px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  gutter: 16px
  margin-mobile: 20px
---

## Brand & Style

The brand identity is rooted in the concept of a "path" (Darb), symbolizing career growth and professional connection within Yemen. The visual language is **Corporate Modern**, balancing traditional Yemeni reliability with a clean, contemporary SaaS aesthetic. 

The design system prioritizes trust, accessibility, and clarity. It utilizes a spacious layout to prevent cognitive overload in a service-heavy marketplace. The emotional response should be one of professional empowerment and cultural pride, signaled through the sophisticated interplay of deep green and warm gold.

- **Minimalist Foundations:** Heavy use of white space to separate service categories.
- **RTL-First Design:** All layouts, iconography, and navigation are engineered for Arabic script and right-to-left reading patterns.
- **Professionalism:** High-quality imagery of local craftsmanship and professional services, framed with consistent rounded corners.

## Colors

The palette is derived directly from the brand's identity, emphasizing a "Growth & Value" narrative.

- **Primary Green (#1B6B3E):** Used for primary actions, brand presence, and success states. It represents the "Path" and professional vitality.
- **Accent Gold (#C6963D):** Reserved for highlights, ratings, premium service badges, and secondary interactive elements. It adds a layer of quality and prestige.
- **Neutrals:** A scale of grays from `#212121` (Text) to `#F8F9F8` (Background surfaces) ensures high legibility and soft depth.
- **System Colors:** Standardized Red (#D32F2F) for errors and Amber (#FFA000) for warnings, adjusted to harmonize with the Primary Green.

## Typography

The design system uses **Tajawal**, a modern sans-serif typeface designed specifically for Arabic. It offers a professional, clean, and highly readable geometric structure that fits the marketplace's utilitarian yet modern nature.

- **Hierarchical Contrast:** Use Bold (700) weights for service titles and prices to ensure they stand out in a grid.
- **Readability:** Line heights are slightly increased (1.5x for body text) to accommodate the ascenders and descenders of the Arabic script without crowding.
- **Numeric Data:** Use the font's native numeral style for prices and ratings to maintain visual consistency with the text.

## Layout & Spacing

This design system utilizes a **Fluid Grid** system optimized for mobile-first marketplace browsing.

- **Grid System:** A 4-column grid for mobile and 12-column for desktop.
- **Gutters:** Standardized 16px gutter between cards in a listing view.
- **Rhythm:** An 8px linear scale governs all padding and margins. 
- **Safe Areas:** A 20px horizontal margin is maintained on mobile devices to prevent content from touching the screen edges.
- **Reflow:** Cards transition from single-column vertical stacks on small mobile devices to 2-column grids on larger handhelds.

## Elevation & Depth

To maintain a "Clean & Professional" look, the design system uses **Tonal Layers** supplemented by very soft **Ambient Shadows**.

- **Surface Levels:** 
  - Level 0: Background (#FFFFFF).
  - Level 1: Cards and secondary containers (#F8F9F8).
- **Shadows:** Use a single, highly diffused shadow for interactive cards: `0px 4px 12px rgba(0, 0, 0, 0.05)`. 
- **Interaction:** Upon hover or tap, the elevation increases slightly with a more pronounced shadow to indicate pick-up.
- **Dividers:** Use low-contrast 1px strokes (#E0E0E0) instead of shadows for separating list items to keep the UI light.

## Shapes

The design system uses a consistent **8px (0.5rem)** corner radius for its primary components. This "Rounded" style strikes a balance between friendly approachability and corporate precision.

- **Primary Radius:** 8px for Buttons, Input Fields, and Service Cards.
- **Container Radius:** 16px for large bottom sheets or modal containers.
- **Icon Enclosures:** Circular (100%) backgrounds for category icons to differentiate them from square service thumbnails.

## Components

### Buttons
- **Primary:** Large, 56px height, Rectangular with 8px radius. Background: Primary Green; Text: White; Font: Tajawal Bold.
- **Secondary:** 56px height, 1px border in Primary Green; Text: Primary Green.

### Service Cards
- **Structure:** Vertical layout.
- **Top:** Image/Icon with 8px radius.
- **Content:** Title (Tajawal 700), Provider Name (Tajawal 400, Gray), Price (Tajawal 700, Primary Green) aligned to the left (for RTL), and City/Location (Tajawal 400, with a small location icon).

### Bottom Navigation
- **Fixed:** 5 items (Home, Search, My Orders, Messages, Profile).
- **Style:** 64px height, white background, 1px top border.
- **Active State:** Icon and Label transition to Primary Green. Inactive items remain Neutral Gray.

### Input Fields
- **Design:** Outlined style with 8px radius. Label floats or sits above the field in Tajawal Label-sm.
- **RTL:** Text alignment and icons (like search or eye-toggle) are flipped for the Arabic interface.

### Chips/Badges
- **Status:** Used for "Verified Provider" or "Available Now." Green background with 10% opacity and solid Green text.