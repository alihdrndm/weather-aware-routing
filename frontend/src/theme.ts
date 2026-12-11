import { createTheme, keyframes } from '@mui/material/styles';

export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** One radar sweep: the alert rings and dots repeat at this period. */
export const PULSE_MS = 1600;

export const fadeIn = keyframes`from { opacity: 0; }`;

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#1f4e8c' },
    background: { default: '#f6f6f3', paper: '#ffffff' },
    text: { primary: '#1b1f24', secondary: '#5a6270' },
    divider: '#e3e3de',
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: '"Inter Variable", system-ui, -apple-system, "Segoe UI", sans-serif',
    h1: { fontSize: '1.125rem', fontWeight: 650, letterSpacing: '-0.01em' },
    subtitle1: { fontWeight: 600, lineHeight: 1.4 },
    subtitle2: { fontWeight: 600 },
    overline: { fontWeight: 600, letterSpacing: '0.08em', lineHeight: 1.6 },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiButtonBase: {
      defaultProps: { disableRipple: true },
      styleOverrides: {
        root: ({ theme }) => ({
          '&.Mui-focusVisible': {
            outline: `2px solid ${theme.palette.primary.main}`,
            outlineOffset: 2,
          },
        }),
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          transition: 'background-color 120ms, transform 80ms',
          '&:active': { transform: 'translateY(1px)' },
          [`@media ${REDUCED_MOTION}`]: { '&:active': { transform: 'none' } },
        },
      },
    },
    MuiTextField: { defaultProps: { size: 'small', fullWidth: true } },
    MuiTable: {
      // Scoped here because Inter's tabular figures also widen hyphens in running text.
      styleOverrides: { root: { fontVariantNumeric: 'tabular-nums' } },
    },
    MuiTableCell: {
      styleOverrides: {
        root: ({ theme }) => ({ borderColor: theme.palette.divider }),
        head: ({ theme }) => ({ fontWeight: 600, color: theme.palette.text.secondary }),
      },
    },
  },
});
