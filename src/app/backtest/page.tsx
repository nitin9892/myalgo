'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { PlayCircle } from 'lucide-react';

export default function BacktestRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/forward-test');
  }, [router]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-3 text-center">
      <PlayCircle className="w-10 h-10 text-emerald-400 animate-spin" />
      <p className="text-sm font-semibold text-slate-300">
        Redirecting to Forward Testing Simulator...
      </p>
    </div>
  );
}
