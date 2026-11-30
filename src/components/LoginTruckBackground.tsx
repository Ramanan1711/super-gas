'use client';

import React, { useState } from 'react';
import { Pause, Play } from 'lucide-react';

/**
 * Animated night-highway background featuring a moving Super Gas LPG delivery truck.
 * Uses compositor-only CSS transforms, respects `prefers-reduced-motion`,
 * and provides a WCAG 2.2.2 compliant Pause/Play control.
 */
export default function LoginTruckBackground() {
  const [paused, setPaused] = useState(false);

  return (
    <>
      <div
        className="login-scene pointer-events-none fixed inset-0 overflow-hidden select-none"
        data-paused={paused ? 'true' : 'false'}
        aria-hidden="true"
      >
        {/* Ambient night sky gradients */}
        <div className="absolute -top-[18%] -left-[10%] h-[520px] w-[520px] rounded-full bg-red-600/15 blur-[130px]" />
        <div className="absolute top-[15%] right-[-10%] h-[420px] w-[420px] rounded-full bg-amber-500/10 blur-[120px]" />
        <div className="absolute bottom-[12%] left-[25%] h-[300px] w-[600px] rounded-full bg-red-900/15 blur-[110px]" />

        {/* Subtle stars */}
        <div className="absolute inset-x-0 top-0 h-[55%] opacity-50">
          <span className="absolute top-[12%] left-[14%] h-1 w-1 rounded-full bg-slate-300/60" />
          <span className="absolute top-[22%] left-[28%] h-0.5 w-0.5 rounded-full bg-slate-400/50" />
          <span className="absolute top-[16%] left-[47%] h-1 w-1 rounded-full bg-amber-200/50" />
          <span className="absolute top-[28%] left-[64%] h-0.5 w-0.5 rounded-full bg-slate-300/60" />
          <span className="absolute top-[11%] left-[79%] h-1 w-1 rounded-full bg-slate-200/50" />
          <span className="absolute top-[24%] left-[88%] h-0.5 w-0.5 rounded-full bg-red-200/50" />
        </div>

        {/* Distant city / depot skyline silhouette */}
        <div className="absolute inset-x-0 bottom-[136px] h-32 opacity-35">
          <svg
            viewBox="0 0 1440 140"
            preserveAspectRatio="none"
            className="h-full w-full fill-slate-900"
          >
            <path d="M0,140 L0,92 L48,92 L48,60 L96,60 L96,102 L145,102 L145,42 L195,42 L195,88 L250,88 L250,70 L310,70 L310,110 L370,110 L370,52 L420,52 L420,96 L485,96 L485,36 L540,36 L540,86 L610,86 L610,64 L665,64 L665,106 L730,106 L730,48 L790,48 L790,94 L860,94 L860,68 L915,68 L915,104 L980,104 L980,40 L1038,40 L1038,88 L1105,88 L1105,58 L1165,58 L1165,98 L1235,98 L1235,46 L1295,46 L1295,90 L1360,90 L1360,66 L1440,66 L1440,140 Z" />
          </svg>
        </div>

        {/* Passing streetlights */}
        <div className="login-streetlights absolute inset-x-0 bottom-[124px] flex w-[200%] items-end justify-around">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="flex flex-col items-center">
              <div className="h-1.5 w-5 rounded-full bg-amber-300/60 shadow-[0_0_18px_6px_rgba(251,191,36,0.25)]" />
              <div className="h-24 w-1 bg-slate-800/80" />
            </div>
          ))}
        </div>

        {/* Highway / Road */}
        <div className="absolute inset-x-0 bottom-0 h-[136px] border-t border-slate-800/90 bg-gradient-to-b from-slate-900 via-slate-950 to-black">
          {/* Curb / shoulder highlight */}
          <div className="h-1 w-full bg-gradient-to-r from-transparent via-red-500/20 to-transparent" />

          {/* Dashed road markings */}
          <div className="relative mt-11 h-2 w-full overflow-hidden">
            <div className="login-road-dashes flex w-[200%] items-center gap-12">
              {Array.from({ length: 28 }).map((_, i) => (
                <span
                  key={i}
                  className="h-1.5 w-16 shrink-0 rounded-full bg-amber-400/35"
                />
              ))}
            </div>
          </div>
        </div>

        {/* Moving Super Gas Delivery Truck */}
        <div className="login-truck-track absolute bottom-[62px] left-0 z-0">
          <div className="login-truck-bounce relative flex items-end">
            {/* Exhaust puffs behind truck */}
            <div className="login-exhaust-1 mb-4 -mr-2 h-3 w-3 rounded-full bg-slate-400/25 blur-[1px]" />
            <div className="login-exhaust-2 mb-5 -mr-1 h-2.5 w-2.5 rounded-full bg-slate-400/20 blur-[1px]" />

            {/* Truck SVG */}
            <svg
              width="290"
              height="122"
              viewBox="0 0 290 122"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="drop-shadow-[0_14px_20px_rgba(0,0,0,0.65)]"
            >
              {/* Road shadow under truck */}
              <ellipse cx="145" cy="112" rx="126" ry="7" fill="rgba(0,0,0,0.65)" />

              {/* Headlight beam */}
              <polygon
                points="270,74 360,54 360,112 270,86"
                fill="url(#headlightBeam)"
                className="opacity-80"
              />

              {/* Cargo Flatbed Base */}
              <rect x="16" y="74" width="174" height="14" rx="3" fill="#1E293B" stroke="#334155" strokeWidth="1.5" />

              {/* Cargo Side Cage / Rails */}
              <rect x="18" y="34" width="168" height="40" rx="4" fill="#0F172A" fillOpacity="0.55" stroke="#475569" strokeWidth="1.5" />
              <line x1="18" y1="50" x2="186" y2="50" stroke="#475569" strokeWidth="1.5" />

              {/* LPG Gas Cylinders in Cargo Bay */}
              {[30, 56, 82, 108, 134, 160].map((xPos, idx) => (
                <g key={idx} transform={`translate(${xPos}, 22)`}>
                  {/* Cylinder collar */}
                  <rect x="5" y="0" width="10" height="5" rx="1.5" fill="#94A3B8" />
                  <rect x="8" y="4" width="4" height="3" fill="#CBD5E1" />
                  {/* Cylinder body */}
                  <rect
                    x="1"
                    y="7"
                    width="18"
                    height="45"
                    rx="6"
                    fill={idx % 2 === 0 ? '#BC0118' : '#DC2626'}
                    stroke="#FCA5A5"
                    strokeOpacity="0.35"
                    strokeWidth="1"
                  />
                  {/* Cylinder highlight */}
                  <rect x="4" y="12" width="3.5" height="33" rx="1.75" fill="white" fillOpacity="0.22" />
                  {/* Cylinder band */}
                  <rect x="1" y="25" width="18" height="4" fill="#F8FAFC" fillOpacity="0.2" />
                </g>
              ))}

              {/* Branded Side Panel Banner */}
              <rect x="24" y="54" width="156" height="22" rx="3" fill="#BC0118" stroke="#F87171" strokeOpacity="0.4" strokeWidth="1" />
              <text
                x="102"
                y="68.5"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="10.5"
                fontWeight="800"
                letterSpacing="1.6"
                fontFamily="system-ui, -apple-system, sans-serif"
              >
                SUPER GAS
              </text>

              {/* Truck Cab */}
              <path
                d="M192 32C192 26.4772 196.477 22 202 22H242C247.5 22 252.5 25 255.5 30L269 54C271 57.5 272 61.5 272 65.5V86C272 88.2091 270.209 90 268 90H192V32Z"
                fill="#BC0118"
                stroke="#EF4444"
                strokeOpacity="0.45"
                strokeWidth="1.5"
              />

              {/* Cab Windshield */}
              <path
                d="M214 29H240C243.5 29 246.8 31 248.6 34.1L259.5 53H214V29Z"
                fill="#0F172A"
                stroke="#38BDF8"
                strokeOpacity="0.35"
                strokeWidth="1.2"
              />
              {/* Windshield Glare */}
              <polygon points="220,31 230,31 222,51 216,51" fill="white" fillOpacity="0.14" />

              {/* Cab Door Detail & Handle */}
              <line x1="210" y1="56" x2="210" y2="86" stroke="#7F1D1D" strokeWidth="1.5" />
              <rect x="216" y="61" width="9" height="3" rx="1.5" fill="#E2E8F0" />

              {/* Roof Beacon */}
              <rect x="218" y="16" width="14" height="6" rx="2.5" fill="#F59E0B" />
              <circle cx="225" cy="19" r="9" fill="#FBBF24" fillOpacity="0.2" />

              {/* Front Grille & Bumper */}
              <rect x="266" y="64" width="6" height="14" rx="1.5" fill="#334155" />
              <rect x="264" y="81" width="12" height="8" rx="2" fill="#475569" />

              {/* Headlight */}
              <rect x="267" y="72" width="6" height="6" rx="2" fill="#FEF08A" />

              {/* Taillight */}
              <rect x="14" y="76" width="5" height="7" rx="1.5" fill="#EF4444" />

              {/* Chassis Frame */}
              <rect x="24" y="88" width="240" height="7" rx="2" fill="#0F172A" />

              {/* Rear Wheel */}
              <g className="login-wheel" style={{ transformOrigin: '62px 97px' }}>
                <circle cx="62" cy="97" r="16" fill="#0F172A" stroke="#334155" strokeWidth="2.5" />
                <circle cx="62" cy="97" r="8" fill="#64748B" />
                <circle cx="62" cy="97" r="3" fill="#E2E8F0" />
                <line x1="62" y1="89" x2="62" y2="105" stroke="#1E293B" strokeWidth="2" />
                <line x1="54" y1="97" x2="70" y2="97" stroke="#1E293B" strokeWidth="2" />
              </g>

              {/* Mid-Rear Wheel */}
              <g className="login-wheel" style={{ transformOrigin: '104px 97px' }}>
                <circle cx="104" cy="97" r="16" fill="#0F172A" stroke="#334155" strokeWidth="2.5" />
                <circle cx="104" cy="97" r="8" fill="#64748B" />
                <circle cx="104" cy="97" r="3" fill="#E2E8F0" />
                <line x1="104" y1="89" x2="104" y2="105" stroke="#1E293B" strokeWidth="2" />
                <line x1="96" y1="97" x2="112" y2="97" stroke="#1E293B" strokeWidth="2" />
              </g>

              {/* Front Wheel */}
              <g className="login-wheel" style={{ transformOrigin: '234px 97px' }}>
                <circle cx="234" cy="97" r="16" fill="#0F172A" stroke="#334155" strokeWidth="2.5" />
                <circle cx="234" cy="97" r="8" fill="#64748B" />
                <circle cx="234" cy="97" r="3" fill="#E2E8F0" />
                <line x1="234" y1="89" x2="234" y2="105" stroke="#1E293B" strokeWidth="2" />
                <line x1="226" y1="97" x2="242" y2="97" stroke="#1E293B" strokeWidth="2" />
              </g>

              <defs>
                <linearGradient id="headlightBeam" x1="270" y1="80" x2="360" y2="80" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#FEF08A" stopOpacity="0.42" />
                  <stop offset="1" stopColor="#FEF08A" stopOpacity="0" />
                </linearGradient>
              </defs>
            </svg>
          </div>
        </div>
      </div>

      {/* WCAG 2.2.2 Pause / Play control for persistent background motion */}
      <button
        type="button"
        onClick={() => setPaused((prev) => !prev)}
        className="fixed top-4 right-4 z-20 inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-[11px] font-semibold text-slate-300 backdrop-blur-md transition-colors hover:border-slate-500 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 cursor-pointer"
      >
        {paused ? (
          <>
            <Play className="h-3 w-3 fill-current" />
            <span>Play animation</span>
          </>
        ) : (
          <>
            <Pause className="h-3 w-3 fill-current" />
            <span>Pause animation</span>
          </>
        )}
      </button>
    </>
  );
}
