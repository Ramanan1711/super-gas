'use client';

import React, { useState } from 'react';
import BrandLogo from '@/components/BrandLogo';
import {
  Phone,
  MapPin,
  ChevronRight,
  ArrowLeft,
  AlertTriangle,
  Check,
  Minus,
  Plus,
} from 'lucide-react';
import type { Delivery } from './DeliveryScreen';
import {
  DEFAULT_DELIVERY_PRICING,
  getCanonicalProductCode,
  getCategoryUnitPrice,
  type DeliveryPricingConfig,
} from '@/lib/product-codes';

interface VehicleStockEntry {
  label: string;
  productCode?: string;
  filled: number;
  empty: number;
}

interface CustomerDeliveryScreenProps {
  selectedDelivery: Delivery;
  step: 'CATEGORY' | 'EMPTY_COLLECTION';
  deliveries: Delivery[];
  selectedCategories: string[];
  onToggleCategory: (category: string) => void;
  categoryQuantities: Record<string, number>;
  onUpdateCategoryQuantity: (category: string, delta: number) => void;
  emptyCollectedCounts: Record<string, number>;
  onUpdateEmptyCount: (category: string, delta: number) => void;
  pricing?: DeliveryPricingConfig;
  vehicleStocks?: VehicleStockEntry[];
  onBack: () => void;
  onContinue: () => void;
  onReschedule?: (reason: string) => Promise<void> | void;
  getInitials: (name: string) => string;
}

export default function CustomerDeliveryScreen({
  selectedDelivery,
  step,
  deliveries,
  selectedCategories,
  onToggleCategory,
  categoryQuantities,
  onUpdateCategoryQuantity,
  emptyCollectedCounts,
  onUpdateEmptyCount,
  pricing = DEFAULT_DELIVERY_PRICING,
  vehicleStocks = [],
  onBack,
  onContinue,
  onReschedule,
  getInitials,
}: CustomerDeliveryScreenProps) {
  const [showRescheduleBox, setShowRescheduleBox] = useState(false);
  const [rescheduleReason, setRescheduleReason] = useState('Customer unavailable / Shop closed');
  const [isRescheduling, setIsRescheduling] = useState(false);
  const customerIndex = deliveries.findIndex((d) => d.id === selectedDelivery.id);
  const customerCode = selectedDelivery.customer.customerCode || `CUS-${String(customerIndex >= 0 ? customerIndex + 124 : 124).padStart(5, '0')}`;

  // Dynamic Pending Empty Return count backed by Customer delivery holding history
  const isDomestic =
    selectedDelivery.customer.type?.toLowerCase() === 'domestic' ||
    selectedDelivery.customer.type?.toLowerCase() === 'residential' ||
    selectedDelivery.customer.customerType?.toLowerCase() === 'domestic';

  const pendingEmptyCount =
    selectedDelivery.customer.pendingEmptyHolding ??
    (isDomestic ? 0 : (selectedDelivery.emptyCollected ?? 0));

  const getAvailableFilled = (category: string): number | null => {
    if (!vehicleStocks || vehicleStocks.length === 0) return null;
    const canon = getCanonicalProductCode(category);
    const match = vehicleStocks.find(
      (s) => getCanonicalProductCode(s.productCode || s.label) === canon
    );
    return match ? match.filled : 0;
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-slate-50">
      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3.5">
        {/* Header Card */}
        <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-2xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back"
              className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-800 hover:bg-slate-200 active:scale-95 transition cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 leading-tight">Delivery</h1>
              <p className="text-xs text-slate-500 font-medium">Record cylinder handover</p>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100/90 border border-slate-200/60 flex items-center justify-center p-1.5 shadow-2xs">
            <BrandLogo className="h-4 w-auto object-contain" />
          </div>
        </div>

        {/* Customer Details Card */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3.5">
          {/* Header Row: Name, Code & Red Initials Avatar */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight leading-tight">
                {selectedDelivery.customer.name}
              </h2>
              <div className="inline-block px-2.5 py-0.5 rounded-md text-xs font-semibold text-slate-500 bg-slate-50 border border-slate-200/90 mt-1">
                {customerCode}
              </div>
            </div>

            {/* Red Initials Circle Avatar */}
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#BC0118] text-white font-bold text-base flex items-center justify-center shrink-0 shadow-2xs">
              {getInitials(selectedDelivery.customer.name)}
            </div>
          </div>

          {/* Horizontal Divider */}
          <div className="border-b border-slate-100"></div>

          {/* Contact & Address */}
          <div className="space-y-2">
            <a
              href={`tel:${selectedDelivery.customer.phone}`}
              className="flex items-center gap-2.5 text-slate-800 hover:text-red-600 transition-colors w-fit"
            >
              <Phone className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="text-sm font-semibold tracking-wide">
                {selectedDelivery.customer.phone}
              </span>
            </a>
            <div className="flex items-start gap-2.5 text-slate-500">
              <MapPin className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <p className="text-sm font-normal text-slate-600 leading-snug">
                {selectedDelivery.customer.address || 'Address not provided'}
              </p>
            </div>
          </div>

          {/* Pending Empty Return Banner or First-Time Buyer Status */}
          {pendingEmptyCount > 0 ? (
            <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-3.5 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#92400E]">
                <AlertTriangle className="w-4 h-4 text-[#D97706] stroke-[2.2] shrink-0" />
                <span className="text-xs font-semibold">Pending Empty Return</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E] text-[11px] font-bold border border-[#FDE68A]/60">
                {pendingEmptyCount} {pendingEmptyCount === 1 ? 'Cylinder' : 'Cylinders'}
              </span>
            </div>
          ) : (
            <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-800">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                <span className="text-xs font-semibold">First-Time Buyer</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-md bg-white text-emerald-700 text-[11px] font-bold border border-emerald-200">
                No Empty Return
              </span>
            </div>
          )}
        </div>

        {/* STEP 1: SELECT CATEGORY */}
        {step === 'CATEGORY' && (
          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs">
            <h3 className="text-xs sm:text-[13px] font-black tracking-wider text-slate-900 uppercase mb-4">
              Select Category
            </h3>
            <div className="space-y-4">
              {[
                { name: '14.2 kg Domestic', type: 'Domestic' },
                { name: '19 kg Commercial', type: 'Commercial' },
                { name: '25 kg Commercial', type: 'Commercial' },
                { name: '47.5 kg Industrial', type: 'Industrial' },
                { name: '5 kg Domestic', type: 'Domestic' },
              ].map((rawItem) => {
                const item = {
                  ...rawItem,
                  price: `₹${getCategoryUnitPrice(rawItem.name, pricing).toLocaleString('en-IN')}`,
                };
                const category = item.name;
                const isChecked = selectedCategories.includes(category);
                const availFilled = getAvailableFilled(category);
                const currentQty = categoryQuantities[category] ?? 1;
                const isOutOfStock = availFilled !== null && availFilled <= 0;
                const isAtMaxStock = availFilled !== null && currentQty >= availFilled;
                return (
                  <div
                    key={category}
                    className="flex items-center justify-between min-h-[36px]"
                  >
                    {/* Checkbox & Category Label */}
                    <button
                      type="button"
                      disabled={isOutOfStock && !isChecked}
                      onClick={() => onToggleCategory(category)}
                      className={`flex items-center gap-3.5 text-left group select-none ${
                        isOutOfStock && !isChecked ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-[4px] border-2 flex items-center justify-center transition-colors ${
                          isChecked
                            ? 'border-[#BC0118] bg-[#BC0118] text-white'
                            : 'border-[#BC0118] bg-white group-hover:border-red-700'
                        }`}
                      >
                        {isChecked && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm sm:text-[15px] font-bold text-slate-900 tracking-wide">
                          {category}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                          {item.price}
                        </span>
                        {availFilled !== null && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              availFilled > 0
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                                : 'bg-rose-50 text-rose-600 border border-rose-200/80'
                            }`}
                          >
                            {availFilled} in van
                          </span>
                        )}
                      </div>
                    </button>

                    {/* Quantity Counter (Displayed when checkbox is selected) */}
                    {isChecked && (
                      <div className="flex items-center gap-3 animate-in fade-in zoom-in-95 duration-150">
                        {/* Decrement (-) Button */}
                        <button
                          type="button"
                          aria-label={`Decrease ${category} quantity`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateCategoryQuantity(category, -1);
                          }}
                          className="w-7 h-7 rounded-lg bg-white border border-rose-200/90 shadow-2xs hover:bg-rose-50/40 active:scale-95 flex items-center justify-center text-slate-900 transition cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>

                        {/* Quantity Number */}
                        <span className="font-extrabold text-slate-900 text-sm sm:text-base min-w-[22px] text-center">
                          {currentQty}
                        </span>

                        {/* Increment (+) Button */}
                        <button
                          type="button"
                          disabled={isAtMaxStock}
                          aria-label={`Increase ${category} quantity`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateCategoryQuantity(category, 1);
                          }}
                          className="w-7 h-7 rounded-lg bg-[#E81B24] hover:bg-red-700 disabled:bg-slate-300 disabled:cursor-not-allowed active:scale-95 shadow-xs flex items-center justify-center text-white transition cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[3]" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: EMPTY COLLECTION & SUMMARY */}
        {step === 'EMPTY_COLLECTION' && (
          <>
            {/* Cylinder Breakdown Card */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-2.5">
              <h3 className="text-xs sm:text-[13px] font-black tracking-wider text-slate-900 uppercase">
                Cylinder Breakdown
              </h3>
              <div className="space-y-1.5 pt-1">
                {selectedCategories.length > 0 ? (
                  selectedCategories.map((cat) => (
                    <p key={cat} className="text-sm font-bold text-slate-900 tracking-wide">
                      {cat} X {categoryQuantities[cat] ?? 1}
                    </p>
                  ))
                ) : (
                  <p className="text-sm font-bold text-slate-900 tracking-wide">14.2 kg Domestic X 1</p>
                )}
              </div>
            </div>

            {/* Empty Cylinders Collection Cards */}
            {(selectedCategories.length > 0 ? selectedCategories : ['14.2 kg Domestic']).map((category) => (
              <div
                key={category}
                className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs sm:text-[13px] font-black tracking-wider text-slate-900 uppercase">
                    Empty Cylinders
                  </h3>
                  <span className="text-xs font-bold text-slate-900">
                    {category}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-normal">
                  Enter the quantity collected from the customer
                </p>

                {/* Inner Card */}
                <div className="bg-[#F8FAFC] border border-slate-100 rounded-2xl p-3.5 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Collected
                    </span>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                      <span>Returns</span>
                    </div>
                  </div>

                  {/* Stepper */}
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      aria-label={`Decrease ${category} empty returns`}
                      onClick={() => onUpdateEmptyCount(category, -1)}
                      className="w-8 h-8 rounded-lg bg-white border border-slate-200/90 shadow-2xs hover:bg-slate-50 active:scale-95 flex items-center justify-center text-slate-900 transition cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                    </button>

                    <span className="font-extrabold text-slate-900 text-lg sm:text-xl min-w-[24px] text-center">
                      {emptyCollectedCounts[category] ?? 0}
                    </span>

                    <button
                      type="button"
                      aria-label={`Increase ${category} empty returns`}
                      onClick={() => onUpdateEmptyCount(category, 1)}
                      className="w-8 h-8 rounded-lg bg-[#E81B24] hover:bg-red-700 active:scale-95 shadow-xs flex items-center justify-center text-white transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-slate-400 font-normal">
                  Enter the number of empty cylinders collected.
                </p>
              </div>
            ))}

            {/* Delivery Summary Card */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3">
              <h3 className="text-xs sm:text-[13px] font-black tracking-wider text-slate-600 uppercase">
                Delivery Summary
              </h3>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-slate-600 font-medium">Filled Delivered</span>
                  <span className="font-bold text-slate-900 text-right">
                    {selectedCategories.length > 0
                      ? selectedCategories.map((cat) => `${categoryQuantities[cat] ?? 1}x ${cat}`).join(', ')
                      : '1x 14.2 kg Domestic'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-slate-600 font-medium">Empty Collected</span>
                  <span className="font-bold text-slate-900 text-right">
                    {(() => {
                      const collected = Object.entries(emptyCollectedCounts)
                        .filter(([, count]) => (count ?? 0) > 0)
                        .map(([cat, count]) => `${count}x ${cat}`);
                      return collected.length > 0 ? collected.join(', ') : '0 Collected';
                    })()}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Bottom Action Area */}
      <div className="shrink-0 p-4 pt-2 pb-6 bg-slate-50 border-t border-slate-200/60 space-y-2">
        {showRescheduleBox && onReschedule ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5 shadow-sm">
            <label className="text-[11px] font-bold text-slate-700 block">
              Reschedule Reason
            </label>
            <input
              type="text"
              value={rescheduleReason}
              onChange={(e) => setRescheduleReason(e.target.value)}
              placeholder="e.g. Shop closed, customer requested tomorrow"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRescheduleBox(false)}
                className="flex-1 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isRescheduling || rescheduleReason.trim().length < 3}
                onClick={async () => {
                  setIsRescheduling(true);
                  try {
                    await onReschedule(rescheduleReason.trim());
                    setShowRescheduleBox(false);
                  } finally {
                    setIsRescheduling(false);
                  }
                }}
                className="flex-1 py-2 rounded-xl bg-[#BC0118] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {isRescheduling ? 'Rescheduling...' : 'Confirm Reschedule'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={onContinue}
              disabled={step === 'CATEGORY' && selectedCategories.length === 0}
              className={`w-full py-3.5 rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition active:scale-[0.99] shadow-md cursor-pointer ${
                step === 'CATEGORY' && selectedCategories.length === 0
                  ? 'bg-[#D9D9D9] text-slate-600 hover:bg-[#D0D0D0]'
                  : 'bg-[#E81B24] hover:bg-red-700 text-white'
              }`}
            >
              <span>Continue</span>
              <ChevronRight className="w-4 h-4 stroke-[2.5]" />
            </button>
            {onReschedule &&
              selectedDelivery.status === 'PENDING' &&
              selectedDelivery.id !== selectedDelivery.customerId && (
              <button
                type="button"
                onClick={() => setShowRescheduleBox(true)}
                className="w-full py-2 text-xs font-bold text-slate-500 hover:text-rose-700 transition cursor-pointer"
              >
                Reschedule / Cannot Deliver
              </button>
            )}
            <p className="text-xs text-slate-400 font-normal text-center">
              Invoice will be generated automatically in next step
            </p>
          </>
        )}
      </div>
    </div>
  );
}
