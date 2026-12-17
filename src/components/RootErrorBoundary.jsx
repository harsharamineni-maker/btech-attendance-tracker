import React from 'react';
import { signOut } from 'firebase/auth';
import { AlertTriangle, LogOut, RotateCw } from 'lucide-react';
import { auth, isFirebaseConfigured } from '../firebase';

export default class RootErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      signingOut: false,
    };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected application error.',
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error('RootErrorBoundary caught error:', error, errorInfo);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleSignOutAndReload = async () => {
    this.setState({ signingOut: true });
    try {
      if (isFirebaseConfigured && auth) {
        await signOut(auth);
      }
    } catch (err) {
      console.error('Error signing out during recovery:', err);
    } finally {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[100dvh] bg-[#F2EDE4] dark:bg-[#12150F] text-[#161A11] dark:text-[#F2ECE0] flex items-center justify-center p-5">
        <div className="w-full max-w-md rounded-3xl border border-[#DDD4C4] dark:border-white/15 bg-[#FAF6EE]/95 dark:bg-[#1D2317]/95 shadow-[0_24px_60px_rgba(31,36,24,0.12)] p-6 sm:p-7 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-[#AE422B]/12 border border-[#AE422B]/25 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-[#AE422B]" />
            </div>
            <div>
              <h1 className="font-display text-xl font-medium text-[#161A11]">
                Something went wrong
              </h1>
              <p className="text-xs text-[#4A5042] mt-1 leading-relaxed">
                Bunkly hit a rendering error right after loading your session. You can reload the
                app or sign out cleanly to recover.
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#EFE8DA] border border-[#D8CEBC] px-3.5 py-3 text-xs font-mono text-[#7C2D12] break-words">
            {this.state.errorMessage}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[#3F4F24] hover:bg-[#313E1C] text-white px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              Reload App
            </button>
            <button
              type="button"
              onClick={this.handleSignOutAndReload}
              disabled={this.state.signingOut}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-full border border-[#CFC5B2] bg-white/75 hover:bg-white text-[#2E3427] px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              <LogOut className="w-4 h-4" />
              {this.state.signingOut ? 'Signing out…' : 'Sign Out'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
