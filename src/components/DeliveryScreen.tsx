'use client';

import React, { useState, useMemo } from 'react';
import { useLiveClock } from '@/hooks/useLiveClock';
import MainDeliveryScreen from './MainDeliveryScreen';
import CustomerDeliveryScreen from './CustomerDeliveryScreen';
import InvoiceScreen from './InvoiceScreen';
import PaymentScreen from './PaymentScreen';
import PaymentAllocationScreen from './PaymentAllocationScreen';
import ConfirmDeliveryScreen from './ConfirmDeliveryScreen';
import DeliveryCompletedModal from './DeliveryCompletedModal';
import {
  DEFAULT_DELIVERY_PRICING,
  getCanonicalProductCode,
  getCategoryUnitPrice,
  getCustomerGstPercent,
  type DeliveryPricingConfig,
} from '@/lib/product-codes';

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string | null;
  type: string;
  customerType?: string;
  customerCode?: string;
  currentBalance?: number;
  pendingEmptyHolding?: number;
}

export interface Delivery {
  id: string;
  customerId: string;
  customer: Customer;
  status: 'PENDING' | 'DELIVERED' | 'CANCELLED';
  cylinderType: string;
  quantity: number;
  emptyCollected: number;
  amount: number;
  paymentMethod: string;
  paymentStatus: string;
  notes: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
  sequence?: number;
  taskStatus?: string;
  paidAmount?: number;
  invoiceNumber?: string;
  invoiceTaxAmount?: number;
  items?: Array<{ category: string; quantity: number; emptyCollected: number }>;
}

export interface DeliveryStats {
  totalDeliveries: number;
  completedDeliveries: number;
  pendingDeliveries: number;
  cancelledDeliveries: number;
  emptyCylindersCollected: number;
  totalCollected: number;
  cashInHand: number;
  onlineCollected: number;
}

const defaultStats: DeliveryStats = {
  totalDeliveries: 0,
  completedDeliveries: 0,
  pendingDeliveries: 0,
  cancelledDeliveries: 0,
  emptyCylindersCollected: 0,
  totalCollected: 0,
  cashInHand: 0,
  onlineCollected: 0,
};

interface DeliveryScreenProps {
  initialStats?: DeliveryStats;
  initialDeliveries?: Delivery[];
  initialBottomNav?: 'HOME' | 'CUSTOMERS' | 'STOCKS' | 'EXPENSES' | 'MORE';
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export default function DeliveryScreen({
  initialStats = defaultStats,
  initialDeliveries = [],
  initialBottomNav = 'HOME',
}: DeliveryScreenProps) {
  const liveClock = useLiveClock();
  const [stats, setStats] = useState<DeliveryStats>(initialStats);
  const [deliveries, setDeliveries] = useState<Delivery[]>(initialDeliveries);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Delivery Flow State
  const [selectedDelivery, setSelectedDelivery] = useState<Delivery | null>(null);
  const [step, setStep] = useState<'CATEGORY' | 'EMPTY_COLLECTION' | 'INVOICE' | 'PAYMENT' | 'PAYMENT_ALLOCATION' | 'CONFIRM_DELIVERY' | 'COMPLETED'>('CATEGORY');
  const [selectedCategories, setSelectedCategories] = useState<string[]>(['14.2 kg Domestic']);
  const [categoryQuantities, setCategoryQuantities] = useState<Record<string, number>>({
    '14.2 kg Domestic': 1,
    '19 kg Commercial': 1,
    '47.5 kg Industrial': 1,
    '5 kg Domestic': 1,
  });
  const [emptyCollectedCounts, setEmptyCollectedCounts] = useState<Record<string, number>>({
    '14.2 kg Domestic': 0,
    '19 kg Commercial': 0,
    '47.5 kg Industrial': 0,
    '5 kg Domestic': 0,
  });
  const [deliveredQuantity, setDeliveredQuantity] = useState(1);
  const [emptyCount, setEmptyCount] = useState(0);
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI'>('CASH');
  const [collectedAmount, setCollectedAmount] = useState<number>(0);
  const [outstandingBalance, setOutstandingBalance] = useState<number>(0);
  const [gstRequired, setGstRequired] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };
  const [activeBottomNav, setActiveBottomNav] = useState<'HOME' | 'CUSTOMERS' | 'STOCKS' | 'EXPENSES' | 'MORE'>(initialBottomNav);

  // Cylinder custody stock on van (matching live DB)
  const [filledStock, setFilledStock] = useState(0);
  const [emptyStock, setEmptyStock] = useState(0);
  const [vehicleStocks, setVehicleStocks] = useState<Array<{ label: string; productCode?: string; filled: number; empty: number }>>([]);
  const [showCylinderDetails, setShowCylinderDetails] = useState(false);
  const [fleetControls, setFleetControls] = useState({
    emptyCylinderAuditRequired: true,
    mandatorySignaturePod: true,
  });
  const [commercialPricing, setCommercialPricing] = useState<DeliveryPricingConfig>(DEFAULT_DELIVERY_PRICING);

  // Fetch live delivery tasks & stock on mount
  React.useEffect(() => {
    let ignore = false;
    async function loadTasks() {
      try {
        let deliveriesEmptyCount = 0;
        const res = await fetch('/api/deliveries');
        if (res.ok) {
          const data = await res.json();
          if (!ignore && data.deliveries && Array.isArray(data.deliveries)) {
            setDeliveries(data.deliveries);
            if (data.stats) {
              setStats(data.stats);
              deliveriesEmptyCount = data.stats.emptyCylindersCollected || 0;
            }
            if (data.fleetControls) {
              setFleetControls(data.fleetControls);
            }
            if (data.commercialPricing) {
              setCommercialPricing(data.commercialPricing);
            }
          }
        }

        const invRes = await fetch('/api/inventory/vehicle');
        if (invRes.ok) {
          const invData = await invRes.json();
          if (!ignore && invData.success && invData.data?.summary) {
            setFilledStock(invData.data.summary.totalFilled);
            setEmptyStock(invData.data.summary.totalEmpty);
            if (Array.isArray(invData.data.stocks)) {
              setVehicleStocks(
                invData.data.stocks.map((s: { label?: string; productCode?: string; filled?: number; empty?: number }) => ({
                  label: s.label || s.productCode || 'LPG Cylinder',
                  productCode: s.productCode,
                  filled: Number(s.filled || 0),
                  empty: Number(s.empty || 0),
                }))
              );
            }
          }
        } else if (deliveriesEmptyCount > 0) {
          setEmptyStock(deliveriesEmptyCount);
        }
      } catch (err) {
        console.warn('Could not load deliveries from DB:', err);
      }
    }
    loadTasks();
    return () => {
      ignore = true;
    };
  }, []);

  // Filtered deliveries based on search query, ordered by stop sequence
  const filteredDeliveries = useMemo(() => {
    return deliveries
      .filter((item) => {
        if (searchQuery.trim()) {
          const query = searchQuery.toLowerCase();
          const nameMatch = item.customer.name.toLowerCase().includes(query);
          const phoneMatch = item.customer.phone.toLowerCase().includes(query);
          const addressMatch = (item.customer.address || '').toLowerCase().includes(query);
          const cylinderMatch = item.cylinderType.toLowerCase().includes(query);
          return nameMatch || phoneMatch || addressMatch || cylinderMatch;
        }
        return true;
      })
      .sort((a, b) => (a.sequence || 0) - (b.sequence || 0));
  }, [deliveries, searchQuery]);

  // Toggle category checkbox
  const toggleCategory = (category: string) => {
    const isCurrentlySelected = selectedCategories.includes(category);
    setSelectedCategories((prev) =>
      isCurrentlySelected ? prev.filter((c) => c !== category) : [...prev, category]
    );
    if (isCurrentlySelected) {
      setEmptyCollectedCounts((prev) => {
        if (!(category in prev)) return prev;
        const next = { ...prev };
        delete next[category];
        return next;
      });
    } else {
      setCategoryQuantities((prev) => ({
        ...prev,
        [category]: prev[category] ?? 1,
      }));
    }
  };

  // Update category quantity (clamped to available vehicle filled stock when loaded)
  const updateCategoryQuantity = (category: string, delta: number) => {
    const canon = getCanonicalProductCode(category);
    const stockMatch =
      vehicleStocks.length > 0
        ? vehicleStocks.find((s) => getCanonicalProductCode(s.productCode || s.label) === canon)
        : undefined;
    const maxAllowed =
      vehicleStocks.length > 0 ? Math.max(0, stockMatch?.filled ?? 0) : Infinity;

    setCategoryQuantities((prev) => {
      const next = Math.max(1, (prev[category] ?? 1) + delta);
      if (delta > 0 && Number.isFinite(maxAllowed) && next > maxAllowed) {
        return { ...prev, [category]: Math.max(1, maxAllowed) };
      }
      return { ...prev, [category]: next };
    });
  };

  // Update empty cylinder count
  const updateEmptyCount = (category: string, delta: number) => {
    setEmptyCollectedCounts((prev) => ({
      ...prev,
      [category]: Math.max(0, (prev[category] ?? 0) + delta),
    }));
  };

  // Handle open delivery flow
  const handleStartDelivery = (delivery: Delivery) => {
    setSelectedDelivery(delivery);
    const mapCategoryLabel = (label: string) => {
      const desc = label.toLowerCase();
      if (desc.includes('47.5')) return '47.5 kg Industrial';
      if (desc.includes('25')) return '25 kg Commercial';
      if (desc.includes('5 kg') || desc.includes('5kg')) return '5 kg Domestic';
      if (desc.includes('19')) return '19 kg Commercial';
      return '14.2 kg Domestic';
    };

    const nextQuantities: Record<string, number> = {
      '14.2 kg Domestic': 1,
      '19 kg Commercial': 1,
      '25 kg Commercial': 1,
      '47.5 kg Industrial': 1,
      '5 kg Domestic': 1,
    };
    const nextEmpties: Record<string, number> = {
      '14.2 kg Domestic': 0,
      '19 kg Commercial': 0,
      '25 kg Commercial': 0,
      '47.5 kg Industrial': 0,
      '5 kg Domestic': 0,
    };

    if (delivery.items && delivery.items.length > 0) {
      const cats: string[] = [];
      for (const item of delivery.items) {
        const cat = mapCategoryLabel(item.category);
        if (!cats.includes(cat)) {
          cats.push(cat);
          nextQuantities[cat] = 0;
        }
        nextQuantities[cat] += item.quantity || 0;
        nextEmpties[cat] += item.emptyCollected || 0;
      }
      setSelectedCategories(cats);
      setCategoryQuantities(nextQuantities);
      setEmptyCollectedCounts(nextEmpties);
    } else {
      const initialCategory = mapCategoryLabel(delivery.cylinderType || '');
      const initialEmpty = delivery.emptyCollected ?? 0;
      nextQuantities[initialCategory] = delivery.quantity || 1;
      nextEmpties[initialCategory] = initialEmpty;
      setSelectedCategories([initialCategory]);
      setCategoryQuantities(nextQuantities);
      setEmptyCollectedCounts(nextEmpties);
    }

    setDeliveredQuantity(delivery.quantity || 1);
    setEmptyCount(delivery.emptyCollected ?? 0);
    setPaymentMode(delivery.paymentMethod === 'UPI' ? 'UPI' : 'CASH');
    setGstRequired((delivery.invoiceTaxAmount ?? 0) > 0);
    setStep(delivery.status === 'DELIVERED' ? 'INVOICE' : 'CATEGORY');
  };

  // Close modal
  const handleCloseModal = () => {
    setSelectedDelivery(null);
    setSelectedCategories([]);
    setStep('CATEGORY');
  };

  // Dynamic current invoice total using live agency pricing & GST rate (pre-tax unit prices sent to backend)
  const currentInvoiceTotal = useMemo(() => {
    const sub = selectedCategories.length > 0
      ? selectedCategories.reduce(
          (sum, cat) => sum + (categoryQuantities[cat] ?? 1) * getCategoryUnitPrice(cat, commercialPricing),
          0
        )
      : getCategoryUnitPrice(selectedDelivery?.cylinderType || '14.2 kg Domestic', commercialPricing);
    if (!gstRequired) return sub;
    const gstPercent = getCustomerGstPercent(
      selectedDelivery?.customer?.customerType || selectedDelivery?.customer?.type,
      commercialPricing
    );
    return Math.round((sub + sub * (gstPercent / 100)) * 100) / 100;
  }, [selectedCategories, categoryQuantities, gstRequired, commercialPricing, selectedDelivery]);

  // Complete delivery submission
  const handleConfirmDelivery = async (methodOverride?: 'CASH' | 'UPI', amountOverride?: number) => {
    if (!selectedDelivery || selectedDelivery.status === 'DELIVERED') {
      showToast('This delivery has already been completed.');
      return;
    }
    setIsSubmitting(true);
    const chosenMethod = methodOverride || paymentMode;
    const finalAmount = amountOverride !== undefined ? amountOverride : currentInvoiceTotal;
    try {
      const categoryStr = selectedCategories.length > 0
        ? selectedCategories.map((c) => `${categoryQuantities[c] ?? 1}x ${c}`).join(', ')
        : selectedDelivery.cylinderType;
      const totalDelivered = selectedCategories.length > 0
        ? selectedCategories.reduce((sum, c) => sum + (categoryQuantities[c] ?? 1), 0)
        : deliveredQuantity;
      const totalEmptyCollected =
        selectedCategories.length > 0
          ? selectedCategories.reduce((sum, c) => sum + (emptyCollectedCounts[c] ?? 0), 0)
          : 0;
      // Use exact empty count entered by the driver. 0 is a valid handover amount.
      const finalEmptyCount = selectedCategories.length > 0 ? totalEmptyCollected : emptyCount;

      const itemsPayload = selectedCategories.length > 0
        ? selectedCategories.map((c) => ({
            category: c,
            productCode: getCanonicalProductCode(c),
            filledDelivered: categoryQuantities[c] ?? 1,
            emptyCollected: emptyCollectedCounts[c] ?? 0,
            // Always send pre-tax unitPrice; DeliveryTransactionService applies GST once on subtotal
            unitPrice: getCategoryUnitPrice(c, commercialPricing),
          }))
        : [
            {
              productCode: getCanonicalProductCode(selectedDelivery.cylinderType),
              filledDelivered: totalDelivered || 1,
              emptyCollected: finalEmptyCount,
              unitPrice: getCategoryUnitPrice(selectedDelivery.cylinderType, commercialPricing),
            },
          ];

      const res = await fetch(`/api/deliveries/${selectedDelivery.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountCollected: finalAmount,
          emptyCollected: finalEmptyCount,
          quantity: totalDelivered,
          paymentMethod: chosenMethod === 'UPI' ? 'UPI_QR' : chosenMethod,
          gstRequired,
          notes: `Customer delivery - ${categoryStr}`,
          items: itemsPayload,
        }),
      });

      if (res.ok) {
        const resultJson = await res.json().catch(() => null);
        const createdInvoice = resultJson?.data?.invoice;
        const resolvedPaymentStatus =
          createdInvoice?.paymentStatus ||
          (finalAmount >= currentInvoiceTotal
            ? 'PAID'
            : finalAmount > 0
              ? 'PARTIALLY_PAID'
              : 'UNPAID');

        const completedPatch = {
          status: 'DELIVERED' as const,
          emptyCollected: finalEmptyCount,
          cylinderType: categoryStr,
          items: selectedCategories.map((cat) => ({
            category: cat,
            quantity: categoryQuantities[cat] ?? 1,
            emptyCollected: emptyCollectedCounts[cat] ?? 0,
          })),
          amount:
            createdInvoice?.totalAmount !== undefined
              ? Number(createdInvoice.totalAmount)
              : currentInvoiceTotal,
          paidAmount:
            createdInvoice?.paidAmount !== undefined
              ? Number(createdInvoice.paidAmount)
              : finalAmount,
          invoiceNumber: createdInvoice?.invoiceNumber || undefined,
          invoiceTaxAmount:
            createdInvoice?.taxAmount !== undefined
              ? Number(createdInvoice.taxAmount)
              : undefined,
          paymentMethod: chosenMethod,
          paymentStatus: resolvedPaymentStatus,
          deliveredAt: new Date().toISOString(),
        };

        // Update both deliveries list and selectedDelivery to prevent re-submission
        const wasExistingPending = deliveries.some(
          (d) => d.id === selectedDelivery.id && d.status === 'PENDING'
        );
        const createdTaskId = resultJson?.data?.task?.id || selectedDelivery.id;
        const targetCustomerId = selectedDelivery.customerId;
        const priorCustBalance = Number(
          (selectedDelivery.customer as { currentBalance?: number }).currentBalance || 0
        );
        const nextCustomerBalance = Math.max(
          0,
          Math.round((priorCustBalance + completedPatch.amount - finalAmount) * 100) / 100
        );
        setDeliveries((prev) => {
          let fifoBudget = finalAmount;
          const updated = prev.map((d) => {
            if (d.id === selectedDelivery.id) {
              return {
                ...d,
                ...completedPatch,
                customer: { ...d.customer, currentBalance: nextCustomerBalance },
              };
            }
            if (d.customerId === targetCustomerId) {
              const updatedCustomer = { ...d.customer, currentBalance: nextCustomerBalance };
              if (d.status === 'DELIVERED' && d.paymentStatus !== 'PAID' && fifoBudget > 0) {
                const alreadyPaid = Number((d as Delivery & { paidAmount?: number }).paidAmount || 0);
                const due = Math.max(0, Number(d.amount || 0) - alreadyPaid);
                const applied = Math.min(fifoBudget, due);
                fifoBudget = Math.round((fifoBudget - applied) * 100) / 100;
                const newPaid = alreadyPaid + applied;
                const newStatus = newPaid >= Number(d.amount || 0) ? 'PAID' : 'PARTIAL';
                return {
                  ...d,
                  paidAmount: newPaid,
                  paymentStatus: newStatus,
                  customer: updatedCustomer,
                };
              }
              return { ...d, customer: updatedCustomer };
            }
            return d;
          });
          if (updated.some((d) => d.id === selectedDelivery.id)) {
            return updated;
          }
          return [
            {
              ...selectedDelivery,
              ...completedPatch,
              id: createdTaskId,
              customer: { ...selectedDelivery.customer, currentBalance: nextCustomerBalance },
            },
            ...updated,
          ];
        });
        setSelectedDelivery((prev) => (prev ? { ...prev, ...completedPatch, id: createdTaskId } : null));

        // Update stats
        setStats((prev) => {
          const isCash = chosenMethod === 'CASH';
          return {
            ...prev,
            totalDeliveries: wasExistingPending ? prev.totalDeliveries : prev.totalDeliveries + 1,
            completedDeliveries: prev.completedDeliveries + 1,
            pendingDeliveries: wasExistingPending
              ? Math.max(0, prev.pendingDeliveries - 1)
              : prev.pendingDeliveries,
            emptyCylindersCollected: prev.emptyCylindersCollected + finalEmptyCount,
            totalCollected: prev.totalCollected + finalAmount,
            cashInHand: isCash ? prev.cashInHand + finalAmount : prev.cashInHand,
            onlineCollected: !isCash ? prev.onlineCollected + finalAmount : prev.onlineCollected,
          };
        });

        // Update custody stock
        setFilledStock((prev) => Math.max(0, prev - totalDelivered));
        setEmptyStock((prev) => prev + finalEmptyCount);
        fetch('/api/inventory/vehicle')
          .then((r) => r.json())
          .then((invData) => {
            if (invData?.success && invData?.data?.summary) {
              setFilledStock(invData.data.summary.totalFilled);
              setEmptyStock(invData.data.summary.totalEmpty);
              if (Array.isArray(invData.data.stocks)) {
                setVehicleStocks(
                  invData.data.stocks.map((s: { label?: string; productCode?: string; filled?: number; empty?: number }) => ({
                    label: s.label || s.productCode || 'LPG Cylinder',
                    filled: Number(s.filled || 0),
                    empty: Number(s.empty || 0),
                  }))
                );
              }
            }
          })
          .catch(() => {});

        setStep('COMPLETED');
      } else {
        const errorData = await res.json().catch(() => null);
        showToast(errorData?.error?.message || 'Failed to complete delivery. Please try again.');
      }
    } catch (err) {
      console.error(err);
      showToast('Error connecting to server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="h-screen max-h-screen bg-slate-100 flex justify-center items-center py-0 sm:py-4 text-slate-900 font-sans overflow-hidden">
      {/* Mobile Frame Container */}
      <div className="w-full sm:max-w-[430px] bg-slate-50 h-[100dvh] sm:h-[880px] sm:max-h-[94vh] sm:rounded-[36px] sm:shadow-2xl flex flex-col relative overflow-hidden border border-slate-200/80">
        {toastMessage && (
          <div className="absolute top-3 left-4 right-4 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg text-center">
            {toastMessage}
          </div>
        )}
        
        {/* Mobile Device Status Bar */}
        <div className="shrink-0 px-6 pt-3 pb-2 flex justify-between items-center text-xs font-semibold text-slate-800 bg-white z-10">
          <span>{liveClock}</span>
          <div className="w-20 h-4 bg-slate-900 rounded-full mx-auto hidden sm:block"></div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold">5G</span>
            <div className="w-4 h-2.5 border border-slate-800 rounded-sm p-0.5 flex items-center">
              <div className="h-full w-full bg-slate-800 rounded-[1px]"></div>
            </div>
          </div>
        </div>

        {/* 1. Customer Delivery Screen (Category & Empty Collection Handover) */}
        {selectedDelivery && (step === 'CATEGORY' || step === 'EMPTY_COLLECTION') ? (
          <CustomerDeliveryScreen
            selectedDelivery={selectedDelivery}
            step={step}
            deliveries={deliveries}
            selectedCategories={selectedCategories}
            onToggleCategory={toggleCategory}
            categoryQuantities={categoryQuantities}
            onUpdateCategoryQuantity={updateCategoryQuantity}
            emptyCollectedCounts={emptyCollectedCounts}
            onUpdateEmptyCount={updateEmptyCount}
            pricing={commercialPricing}
            vehicleStocks={vehicleStocks}
            onBack={() => {
              if (step === 'EMPTY_COLLECTION') {
                setStep('CATEGORY');
              } else {
                handleCloseModal();
              }
            }}
            onContinue={() => {
              if (step === 'CATEGORY') {
                setStep('EMPTY_COLLECTION');
              } else {
                setStep('INVOICE');
              }
            }}
            onReschedule={async (reason) => {
              try {
                const res = await fetch(`/api/deliveries/${selectedDelivery.id}/reschedule`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ reason }),
                });
                const json = await res.json().catch(() => null);
                if (!res.ok || !json?.success) {
                  setToastMessage(json?.error?.message || 'Could not reschedule delivery');
                  setTimeout(() => setToastMessage(null), 3500);
                  return;
                }
                setDeliveries((prev) =>
                  prev.map((d) =>
                    d.id === selectedDelivery.id
                      ? { ...d, status: 'CANCELLED', taskStatus: 'RESCHEDULED', notes: reason }
                      : d
                  )
                );
                setStats((prev) => ({
                  ...prev,
                  pendingDeliveries: Math.max(0, prev.pendingDeliveries - 1),
                  cancelledDeliveries: prev.cancelledDeliveries + 1,
                }));
                handleCloseModal();
                setToastMessage(json.data?.message || 'Delivery rescheduled for next trip.');
                setTimeout(() => setToastMessage(null), 3500);
              } catch {
                setToastMessage('Network error while rescheduling delivery');
                setTimeout(() => setToastMessage(null), 3500);
              }
            }}
            getInitials={getInitials}
          />
        ) : selectedDelivery && step === 'INVOICE' ? (
          /* 2. Invoice Screen */
          <InvoiceScreen
            selectedDelivery={selectedDelivery}
            deliveries={deliveries}
            selectedCategories={selectedCategories}
            categoryQuantities={categoryQuantities}
            emptyCollectedCounts={emptyCollectedCounts}
            gstRequired={gstRequired}
            pricing={commercialPricing}
            onToggleGst={() => setGstRequired((prev) => !prev)}
            onBack={() => {
              if (selectedDelivery.status === 'DELIVERED') {
                handleCloseModal();
              } else {
                setStep('EMPTY_COLLECTION');
              }
            }}
            onContinueToPayment={() => setStep('PAYMENT')}
            isSubmitting={isSubmitting}
            getInitials={getInitials}
          />
        ) : selectedDelivery && step === 'PAYMENT' ? (
          /* 3. Payment Screen */
          <PaymentScreen
            selectedDelivery={selectedDelivery}
            deliveries={deliveries}
            currentInvoiceAmount={currentInvoiceTotal}
            onBack={() => setStep('INVOICE')}
            onContinueToAllocation={(paymentMethod, amountCollected) => {
              setPaymentMode(paymentMethod);
              setCollectedAmount(amountCollected);
              setStep('PAYMENT_ALLOCATION');
            }}
            isSubmitting={isSubmitting}
            getInitials={getInitials}
          />
        ) : selectedDelivery && step === 'PAYMENT_ALLOCATION' ? (
          /* 3.5. Payment Allocation Screen (Automated FIFO settlement) */
          <PaymentAllocationScreen
            selectedDelivery={selectedDelivery}
            deliveries={deliveries}
            currentInvoiceAmount={currentInvoiceTotal}
            amountReceived={collectedAmount}
            paymentMethod={paymentMode}
            onBack={() => setStep('PAYMENT')}
            onContinueToConfirmation={(uncollected) => {
              setOutstandingBalance(uncollected);
              setStep('CONFIRM_DELIVERY');
            }}
            isSubmitting={isSubmitting}
            getInitials={getInitials}
          />
        ) : selectedDelivery && step === 'CONFIRM_DELIVERY' ? (
          /* 3.6. Confirm Delivery Screen (Final transaction review & sign-off) */
          <div className="flex-1 flex flex-col min-h-0">
            {(fleetControls.mandatorySignaturePod || fleetControls.emptyCylinderAuditRequired) && (
              <div className="mx-4 mt-2 mb-1 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900 flex flex-wrap gap-x-3 gap-y-0.5 shrink-0">
                {fleetControls.mandatorySignaturePod && (
                  <span>• Customer POD / signature required</span>
                )}
                {fleetControls.emptyCylinderAuditRequired && (
                  <span>• Empty cylinder count audit enabled</span>
                )}
              </div>
            )}
            <ConfirmDeliveryScreen
              selectedDelivery={selectedDelivery}
              deliveries={deliveries}
              selectedCategories={selectedCategories}
              categoryQuantities={categoryQuantities}
              emptyCollectedCounts={emptyCollectedCounts}
              deliveredQuantity={deliveredQuantity}
              currentInvoiceAmount={currentInvoiceTotal}
              amountReceived={collectedAmount}
              paymentMethod={paymentMode}
              totalOutstandingBalance={outstandingBalance}
              vanEmptyCollected={stats.emptyCylindersCollected + Object.values(emptyCollectedCounts).reduce((a, b) => a + b, 0)}
              onBack={() => setStep('PAYMENT_ALLOCATION')}
              onConfirmDelivery={() => {
                handleConfirmDelivery(paymentMode, collectedAmount);
              }}
              isSubmitting={isSubmitting}
              getInitials={getInitials}
            />
          </div>
        ) : (
          /* 4. Main Delivery Screen (Dashboard) */
          <MainDeliveryScreen
            deliveries={filteredDeliveries}
            stats={stats}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            filledStock={filledStock}
            emptyStock={emptyStock}
            vehicleStocks={vehicleStocks}
            showCylinderDetails={showCylinderDetails}
            setShowCylinderDetails={setShowCylinderDetails}
            activeBottomNav={activeBottomNav}
            setActiveBottomNav={setActiveBottomNav}
            onStartDelivery={handleStartDelivery}
            isSubmitting={isSubmitting}
            getInitials={getInitials}
          />
        )}

        {/* 4. Delivery Completed Success Modal */}
        {step === 'COMPLETED' && selectedDelivery && (
          <DeliveryCompletedModal
            selectedDelivery={selectedDelivery}
            deliveries={deliveries}
            selectedCategories={selectedCategories}
            categoryQuantities={categoryQuantities}
            emptyCollectedCounts={emptyCollectedCounts}
            deliveredQuantity={deliveredQuantity}
            amountReceived={collectedAmount}
            outstandingBalance={outstandingBalance}
            onShareAndReturn={handleCloseModal}
            onViewReceipt={() => setStep('INVOICE')}
          />
        )}

      </div>
    </div>
  );
}
