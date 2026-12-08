import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import { Component } from 'react';
import type { ReactNode } from 'react';

type Props = { what: string; children: ReactNode };

/** A lazy chunk that fails to load (deploy, flaky network) breaks only its own part of the page. */
export class ChunkBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Alert
        severity="error"
        action={
          <Button color="inherit" size="small" onClick={() => window.location.reload()}>
            Reload
          </Button>
        }
      >
        The {this.props.what} could not load.
      </Alert>
    );
  }
}
