'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import AdminSidebar from './AdminSidebar';
import AdminProfileBranchMenu from './AdminProfileBranchMenu';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { useAdminPermissions } from '@/hooks/useAdminPermissions';
import { downloadCsv } from '@/lib/export-utils';
import {
  Bell,
  Download,
  Plus,
  PlusCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ShieldCheck,
  X,
  Check,
  Truck,
  RotateCcw,
  MapPin,
  Flame,
  Printer,
} from 'lucide-react';

interface PartnerMovement {
  id: string;
  name: string;
  code: string;
  route: string;
  filledIssued: number;
  filledReturned: number;
  emptyCollected: number;
  emptyDeposited: number;
  currentFilled: number;
  currentEmpty: number;
  lastDispatch: string;
  status: 'In Field' | 'Depot' | 'Not Started';
}

interface StockItem {
  id: string;
  type: string;
  category: 'Domestic' | 'Commercial' | 'Industrial';
  state: 'FILLED' | 'EMPTY' | 'DAMAGED';
  openingBalance: number;
  stockReceived: number;
  issuedToPartners: number;
  returnedByPartners: number;
  adjustments: number;
  availableQuantity: number;
  minReserveLevel: string;
  status: 'Low Stock' | 'Available' | 'Healthy' | 'Adequate' | 'Damaged';
}

interface AuditRecord {
  id: string;
  ref: string;
  dateTime: string;
  type: 'Issue to Partner' | 'Empty Return' | 'Refill Arrival' | 'Dispatch to Plant';
  condition: 'FILLED' | 'EMPTY';
  quantity: string;
  source: string;
  destination: string;
  recordedBy: string;
  status: 'COMPLETED' | 'PENDING';
}



export default function AdminInventoryPage() {
  const { can } = useAdminPermissions();
  const { selectedBranch } = useAdminBranch();
  const activeDepotCode = selectedBranch;
  const [showAlertBanner, setShowAlertBanner] = useState(true);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [depotProducts, setDepotProducts] = useState<
    Array<{ productId: string; code: string; label: string; filled: number; empty: number; damaged?: number }>
  >([]);
  const [issuingQuick, setIssuingQuick] = useState(false);
  const [issuingModal, setIssuingModal] = useState(false);
  const [isLoadingPartners, setIsLoadingPartners] = useState(true);
  const [isSavingAudit, setIsSavingAudit] = useState(false);
  const [auditProductId, setAuditProductId] = useState('');

  interface QuickIssueCylinderRow {
    id: string;
    type: string;
    qty: number;
  }

  // Quick Issue Form State
  const [issuePartner, setIssuePartner] = useState('');
  const [quickIssueRows, setQuickIssueRows] = useState<QuickIssueCylinderRow[]>([
    {
      id: 'qi-1',
      type: '',
      qty: 10,
    },
  ]);

  const handleAddQuickIssueRow = () => {
    const defaultProdId = depotProducts[0]?.productId || '19.5 kg Commercial (Red)';
    setQuickIssueRows((prev) => [
      ...prev,
      {
        id: `qi-${Date.now()}-${prev.length + 1}`,
        type: defaultProdId,
        qty: 10,
      },
    ]);
    triggerToast('Added cylinder type row.');
  };

  const handleUpdateQuickIssueRow = (id: string, field: 'type' | 'qty', val: string | number) => {
    setQuickIssueRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: val } : row))
    );
  };

  const handleRemoveQuickIssueRow = (id: string) => {
    if (quickIssueRows.length <= 1) return;
    setQuickIssueRows((prev) => prev.filter((row) => row.id !== id));
  };

  // Record Empty Return Form State
  const [returnPartner, setReturnPartner] = useState('');
  const [returnProductId, setReturnProductId] = useState('');
  const [returnQty, setReturnQty] = useState('1');
  const [returningEmpty, setReturningEmpty] = useState(false);
  const [inspectionRemarks, setInspectionRemarks] = useState(
    'All seals checked; zero tare-weight valve leakages'
  );
  const [inspectionChecked, setInspectionChecked] = useState(true);

  // Agency Stock Filter Tab
  const [stockCategoryFilter, setStockCategoryFilter] = useState<'All' | 'Commercial' | 'Domestic' | 'Industrial'>('All');

  // Audit Ledger Filter Chips
  const [auditFilter, setAuditFilter] = useState<'All' | 'Issues' | 'Returns' | 'Plant' | 'Refills'>('All');

  // Modals state
  const [showRefillModal, setShowRefillModal] = useState(false);
  const [refillProductId, setRefillProductId] = useState('');
  const [refillQty, setRefillQty] = useState('100');
  const [refillPlantSource, setRefillPlantSource] = useState(
    'Indian Oil Bottling Plant - Madurai Division'
  );
  const [submittingRefill, setSubmittingRefill] = useState(false);
  const [showStockMovementModal, setShowStockMovementModal] = useState(false);
  const [viewPartnerDetails, setViewPartnerDetails] = useState<PartnerMovement | null>(null);

  interface CylinderMovementItem {
    id: string;
    size: string;
    state: string;
    quantity: string;
    price: string;
  }

  // Record Stock Movement Modal State
  const [movementCategory, setMovementCategory] = useState('Receive Filled Cylinders');
  const [movementPartnerId, setMovementPartnerId] = useState('');
  const [truckBillNumber, setTruckBillNumber] = useState('');
  const [committingMovement, setCommittingMovement] = useState(false);
  const [cylinderItems, setCylinderItems] = useState<CylinderMovementItem[]>([
    {
      id: 'c-1',
      size: '',
      state: 'Filled (Sealed & Checked)',
      quantity: '20',
      price: '',
    },
  ]);

  const handleAddCylinderCategory = () => {
    const defaultProdId = depotProducts[0]?.productId || '';
    setCylinderItems((prev) => [
      ...prev,
      {
        id: `c-${Date.now()}-${prev.length + 1}`,
        size: defaultProdId,
        state: 'Filled (Sealed & Checked)',
        quantity: '20',
        price: '',
      },
    ]);
    triggerToast('Added cylinder category row.');
  };

  const handleUpdateCylinderItem = (
    id: string,
    field: keyof CylinderMovementItem,
    val: string
  ) => {
    setCylinderItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: val } : item))
    );
  };

  const handleRemoveCylinderItem = (id: string) => {
    if (cylinderItems.length <= 1) return;
    setCylinderItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleCommitMovementEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (committingMovement) return;

    const isPartnerHandover =
      movementCategory === 'Issue to Delivery Partner' ||
      movementCategory === 'Receive Empty Cylinders';

    const parsedItems = cylinderItems
      .map((ci) => {
        const qty = parseInt(ci.quantity, 10) || 0;
        const matchedProd =
          depotProducts.find((p) => p.productId === ci.size) ||
          depotProducts.find((p) => p.label.toLowerCase() === ci.size.toLowerCase());
        const itemState: 'FILLED' | 'EMPTY' | 'DAMAGED' =
          ci.state.includes('Damaged') || ci.state.includes('Defect')
            ? 'DAMAGED'
            : ci.state.includes('Empty')
            ? 'EMPTY'
            : 'FILLED';
        return {
          productId: matchedProd?.productId || ci.size,
          productCode: matchedProd?.code,
          state: itemState,
          quantity: qty,
        };
      })
      .filter((i) => i.productId && i.quantity !== 0);

    if (parsedItems.length === 0) {
      triggerToast('Please select a valid cylinder product and non-zero quantity.');
      return;
    }

    if (movementCategory !== 'Stock Adjustment' && parsedItems.some((i) => i.quantity < 0)) {
      triggerToast('Quantity must be positive for this movement category.');
      return;
    }

    const totalQty = parsedItems.reduce((sum, i) => sum + Math.abs(i.quantity), 0);
    const refNum = truckBillNumber.trim();

    setCommittingMovement(true);
    try {
      if (isPartnerHandover) {
        const selectedPartner = movements.find((m) => m.id === movementPartnerId);
        if (!selectedPartner) {
          triggerToast('Please select a valid delivery partner.');
          return;
        }

        const isIssue = movementCategory === 'Issue to Delivery Partner';
        const transferType = isIssue ? 'LOAD_VEHICLE' : 'UNLOAD_VEHICLE';

        const res = await fetch('/api/inventory/handover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            depotCode: activeDepotCode,
            partnerId: selectedPartner.id,
            partnerCode: selectedPartner.code,
            transferType,
            notes: refNum ? `${movementCategory} (Ref: ${refNum})` : movementCategory,
            items: parsedItems.map((pi) => ({
              productId: pi.productId,
              productCode: pi.productCode,
              filledQuantity: isIssue ? Math.abs(pi.quantity) : 0,
              emptyQuantity: !isIssue && pi.state !== 'DAMAGED' ? Math.abs(pi.quantity) : 0,
              damagedQuantity: !isIssue && pi.state === 'DAMAGED' ? Math.abs(pi.quantity) : 0,
            })),
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          triggerToast(
            data?.error?.message || data?.message || 'Failed to record partner handover.'
          );
          return;
        }

        const transferCode =
          data.data?.transfer?.transferCode ||
          refNum ||
          `#MV-${(auditRecords.length + 1).toString().padStart(6, '0')}`;

        setAuditRecords((prev) => [
          {
            id: data.data?.transfer?.id || `a-${prev.length + 1}`,
            ref: transferCode,
            dateTime: 'Just Now',
            type: isIssue ? 'Issue to Partner' : 'Empty Return',
            condition: isIssue ? 'FILLED' : 'EMPTY',
            quantity: isIssue ? `${totalQty} units` : `+${totalQty} units`,
            source: isIssue ? 'Depot Yard Central' : `${selectedPartner.name} (${selectedPartner.code})`,
            destination: isIssue ? `${selectedPartner.name} (${selectedPartner.code})` : 'Depot Yard Empties',
            recordedBy: 'Agency Admin',
            status: 'COMPLETED',
          },
          ...prev,
        ]);

        await refreshInventoryData();
        triggerToast(`${movementCategory} saved (${transferCode}): ${totalQty} units.`);
        setShowStockMovementModal(false);
        return;
      }

      // Depot-level movement: DEPOT_REFILL, PLANT_DISPATCH, or STOCK_ADJUSTMENT
      const movementType =
        movementCategory === 'Dispatch Empty Cylinders to Plant'
          ? 'PLANT_DISPATCH'
          : movementCategory === 'Stock Adjustment'
          ? 'STOCK_ADJUSTMENT'
          : 'DEPOT_REFILL';

      const priceNotes = cylinderItems
        .filter((ci) => ci.price.trim())
        .map((ci) => {
          const label = depotProducts.find((p) => p.productId === ci.size)?.label || ci.size;
          return `${label}: ₹${ci.price.trim()}`;
        })
        .join(', ');
      const fullNotes = [
        movementCategory,
        refNum ? `Ref: ${refNum}` : '',
        priceNotes ? `Unit Prices: ${priceNotes}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      if (activeDepotCode === 'ALL') {
        triggerToast('Select a specific branch depot (top right) to record depot stock movements.');
        return;
      }

      const res = await fetch('/api/inventory/depot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          depotCode: activeDepotCode,
          movementType,
          referenceNumber: refNum || undefined,
          notes: fullNotes,
          items: parsedItems.map((pi) => ({
            productId: pi.productId,
            state: pi.state,
            quantity: pi.quantity,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        triggerToast(
          data?.error?.message || data?.message || 'Failed to record depot stock movement.'
        );
        return;
      }

      const transferCode =
        data.data?.transfer?.transferCode ||
        refNum ||
        `#MV-${(auditRecords.length + 1).toString().padStart(6, '0')}`;
      const firstState = parsedItems[0].state;
      const auditType: AuditRecord['type'] =
        movementType === 'PLANT_DISPATCH' ? 'Dispatch to Plant' : 'Refill Arrival';

      setAuditRecords((prev) => [
        {
          id: data.data?.transfer?.id || `a-${prev.length + 1}`,
          ref: transferCode,
          dateTime: 'Just Now',
          type: auditType,
          condition: firstState === 'FILLED' ? 'FILLED' : 'EMPTY',
          quantity:
            movementType === 'PLANT_DISPATCH' ? `-${totalQty} units` : `+${totalQty} units`,
          source:
            movementType === 'PLANT_DISPATCH' ? 'Depot Yard Empties' : 'Plant Indent / External Truck',
          destination:
            movementType === 'PLANT_DISPATCH' ? 'Bottling Plant' : 'Depot Yard Central',
          recordedBy: 'Agency Admin',
          status: 'COMPLETED',
        },
        ...prev,
      ]);

      await refreshInventoryData();
      triggerToast(`Depot movement saved under ref ${transferCode} (${totalQty} units).`);
      setShowStockMovementModal(false);
    } catch (err) {
      console.error('Could not persist stock movement:', err);
      triggerToast('Network error while saving stock movement.');
    } finally {
      setCommittingMovement(false);
    }
  };

  // Record Cylinder Issue Modal State
  const [showRecordCylinderIssueModal, setShowRecordCylinderIssueModal] = useState(false);
  const [modalSelectedPartner, setModalSelectedPartner] = useState('');
  const [gatePassNotes, setGatePassNotes] = useState('');

  interface IssueCylinderItem {
    id: string;
    size: string;
    quantity: string;
  }

  const [issueCylinderItems, setIssueCylinderItems] = useState<IssueCylinderItem[]>([
    {
      id: 'issue-1',
      size: '',
      quantity: '10',
    },
  ]);

  const handleAddIssueCylinderSize = () => {
    const defaultProdId = depotProducts[1]?.productId || depotProducts[0]?.productId || '19.2 Kg Commercial';
    setIssueCylinderItems((prev) => [
      ...prev,
      {
        id: `issue-${Date.now()}-${prev.length + 1}`,
        size: defaultProdId,
        quantity: '10',
      },
    ]);
    triggerToast('Added cylinder size row.');
  };

  const handleUpdateIssueCylinderItem = (
    id: string,
    field: keyof IssueCylinderItem,
    val: string
  ) => {
    setIssueCylinderItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: val } : item))
    );
  };

  const handleRemoveIssueCylinderItem = (id: string) => {
    if (issueCylinderItems.length <= 1) return;
    setIssueCylinderItems((prev) => prev.filter((item) => item.id !== id));
  };

  // Datasets state
  const [movements, setMovements] = useState<PartnerMovement[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [auditRecords, setAuditRecords] = useState<AuditRecord[]>([]);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerTotalPages, setLedgerTotalPages] = useState(1);
  const [ledgerTotalCount, setLedgerTotalCount] = useState(0);
  const [ledgerPartnerId, setLedgerPartnerId] = useState('');
  const [currentUser, setCurrentUser] = useState<{ name: string; roleLabel: string }>({
    name: 'Agency Admin',
    roleLabel: 'HQ Branch',
  });
  const [depotInfo, setDepotInfo] = useState<{ name: string; city: string; code: string }>({
    name: 'Central Depot',
    city: 'Madurai',
    code: 'MDU-HQ',
  });
  const [maxVanCapacity, setMaxVanCapacity] = useState<number>(30);
  const [physicalAuditInput, setPhysicalAuditInput] = useState<string>('');
  const [ledgerCounts, setLedgerCounts] = useState({
    All: 0,
    Issues: 0,
    Returns: 0,
    Plant: 0,
    Refills: 0,
  });

  const fetchLedgerData = async (
    filter: string,
    page: number,
    partnerId: string,
    isCancelled?: () => boolean
  ) => {
    try {
      const params = new URLSearchParams({
        depotCode: activeDepotCode,
        type: filter,
        page: String(page),
        limit: '10',
      });
      if (partnerId) {
        params.set('partnerId', partnerId);
      }
      const res = await fetch(`/api/inventory/ledger?${params.toString()}`);
      if (!res.ok) {
        if (!isCancelled?.()) {
          setAuditRecords([]);
          setLedgerTotalPages(1);
          setLedgerTotalCount(0);
        }
        return;
      }
      const json = await res.json();
      if (!isCancelled?.() && json.success && Array.isArray(json.data?.records)) {
        setAuditRecords(json.data.records);
        if (json.data.pagination) {
          setLedgerTotalPages(json.data.pagination.totalPages || 1);
          setLedgerTotalCount(json.data.pagination.totalCount || 0);
        }
        if (json.data.counts) {
          setLedgerCounts(json.data.counts);
        }
      }
    } catch (err) {
      console.warn('Could not load inventory audit ledger:', err);
    }
  };

  const ledgerParamsRef = useRef({ auditFilter, ledgerPage, ledgerPartnerId });
  useEffect(() => {
    ledgerParamsRef.current = { auditFilter, ledgerPage, ledgerPartnerId };
  }, [auditFilter, ledgerPage, ledgerPartnerId]);

  const refreshInventoryData = async (isCancelled?: () => boolean) => {
    try {
      const meRes = await fetch('/api/auth/me');
      if (meRes.ok) {
        const meJson = await meRes.json();
        const u = meJson?.data?.user;
        if (!isCancelled?.() && u) {
          setCurrentUser({
            name: u.name || 'Agency Admin',
            roleLabel:
              u.role === 'SUPER_ADMIN'
                ? 'Super Admin'
                : u.role === 'ADMIN'
                ? 'Depot Admin'
                : 'HQ Branch',
          });
        }
      }

      const settingsRes = await fetch('/api/admin/settings');
      if (settingsRes.ok) {
        const sJson = await settingsRes.json();
        const cap = sJson?.data?.settings?.fleetControls?.maxVanCapacity;
        if (!isCancelled?.() && typeof cap === 'number' && cap > 0) {
          setMaxVanCapacity(cap);
        }
      }

      const depotRes = await fetch(`/api/inventory/depot?depotCode=${encodeURIComponent(activeDepotCode)}`);
      if (!depotRes.ok) {
        if (!isCancelled?.()) {
          setStockItems([]);
          setDepotProducts([]);
          setDepotInfo({
            name: activeDepotCode,
            city: activeDepotCode,
            code: activeDepotCode,
          });
        }
      } else {
        const json = await depotRes.json();
        if (!isCancelled?.() && json.success && json.data?.depot) {
          setDepotInfo({
            name: json.data.depot.name || 'Central Depot',
            city: json.data.depot.city || 'Madurai',
            code: json.data.depot.code || 'MDU-HQ',
          });
        }
        if (!isCancelled?.() && json.success && Array.isArray(json.data?.inventory)) {
          const mappedStock: StockItem[] = [];
          const productsList: Array<{
            productId: string;
            code: string;
            label: string;
            filled: number;
            empty: number;
            damaged?: number;
          }> = [];

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          json.data.inventory.forEach((inv: any, idx: number) => {
            const isDomestic = inv.code.includes('DOM') || inv.code.includes('14.2');
            const isInd = inv.code.includes('IND') || inv.code.includes('47.5');
            const category: StockItem['category'] = isDomestic
              ? 'Domestic'
              : isInd
              ? 'Industrial'
              : 'Commercial';

            productsList.push({
              productId: inv.productId,
              code: inv.code,
              label: inv.label,
              filled: inv.filled,
              empty: inv.empty,
              damaged: inv.damaged ?? 0,
            });

            const fd = inv.filledDaily || {};
            const ed = inv.emptyDaily || {};

            mappedStock.push({
              id: `stock-f-${idx}`,
              type: inv.label,
              category,
              state: 'FILLED',
              openingBalance: fd.openingBalance ?? inv.filled,
              stockReceived: fd.stockReceived ?? 0,
              issuedToPartners: fd.issuedToPartners ?? 0,
              returnedByPartners: fd.returnedByPartners ?? 0,
              adjustments: fd.adjustments ?? 0,
              availableQuantity: inv.filled,
              minReserveLevel: '100 units',
              status: inv.filled < 20 ? 'Low Stock' : 'Healthy',
            });

            mappedStock.push({
              id: `stock-e-${idx}`,
              type: inv.label,
              category,
              state: 'EMPTY',
              openingBalance: ed.openingBalance ?? inv.empty,
              stockReceived: ed.stockReceived ?? 0,
              issuedToPartners: ed.issuedToPartners ?? 0,
              returnedByPartners: ed.returnedByPartners ?? 0,
              adjustments: ed.adjustments ?? 0,
              availableQuantity: inv.empty,
              minReserveLevel: 'Max 250',
              status: 'Available',
            });

            if (Number(inv.damaged || 0) > 0) {
              mappedStock.push({
                id: `stock-d-${idx}`,
                type: inv.label,
                category,
                state: 'DAMAGED',
                openingBalance: inv.damaged ?? 0,
                stockReceived: 0,
                issuedToPartners: 0,
                returnedByPartners: 0,
                adjustments: 0,
                availableQuantity: inv.damaged ?? 0,
                minReserveLevel: '0',
                status: 'Damaged',
              });
            }
          });

          setStockItems(mappedStock);
          setDepotProducts(productsList);

          if (productsList.length > 0) {
            const validIds = new Set(productsList.map((p) => p.productId));
            setQuickIssueRows((prev) =>
              prev.map((row, idx) =>
                validIds.has(row.type)
                  ? row
                  : { ...row, type: productsList[idx % productsList.length].productId }
              )
            );
            setIssueCylinderItems((prev) =>
              prev.map((item, idx) =>
                validIds.has(item.size)
                  ? item
                  : { ...item, size: productsList[idx % productsList.length].productId }
              )
            );
            setReturnProductId((prev) => (validIds.has(prev) ? prev : productsList[0].productId));
            setCylinderItems((prev) =>
              prev.map((item, idx) =>
                validIds.has(item.size)
                  ? item
                  : { ...item, size: productsList[idx % productsList.length].productId }
              )
            );
            setRefillProductId((prev) => (validIds.has(prev) ? prev : productsList[0].productId));
            setAuditProductId((prev) => (validIds.has(prev) ? prev : productsList[0].productId));
          }
        }
      }

      const branchQuery =
        activeDepotCode && activeDepotCode !== 'ALL'
          ? `?branch=${encodeURIComponent(activeDepotCode)}`
          : '';
      const driversRes = await fetch(`/api/drivers${branchQuery}`);
      if (driversRes.ok) {
        const dJson = await driversRes.json();
        if (!isCancelled?.() && dJson.success && Array.isArray(dJson.data?.partners)) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const mappedMovements: PartnerMovement[] = dJson.data.partners.map((p: any, i: number) => ({
            id: p.id || `pm-${i}`,
            name: p.name,
            code: p.code || p.partnerCode || `DP-00${i + 1}`,
            route: p.route || p.address?.split(',')?.[0] || 'Central Route',
            filledIssued: p.filledIssuedToday ?? 0,
            filledReturned: p.filledReturnedToday ?? 0,
            emptyCollected: p.emptyCollectedToday ?? 0,
            emptyDeposited: p.emptyDepositedToday ?? 0,
            currentFilled: p.filledCylinders || 0,
            currentEmpty: p.emptyCylinders || 0,
            lastDispatch: p.lastDispatch || 'No Dispatch',
            status:
              p.status === 'SUSPENDED'
                ? 'Not Started'
                : p.todayTripStatus === 'IN_PROGRESS' || (p.filledCylinders || 0) > 0
                ? 'In Field'
                : p.todayTripStatus === 'COMPLETED'
                ? 'Depot'
                : 'Not Started',
          }));
          setMovements(mappedMovements);

          if (mappedMovements.length > 0) {
            const validPartnerIds = new Set(mappedMovements.map((m) => m.id));
            setIssuePartner((prev) => (validPartnerIds.has(prev) ? prev : mappedMovements[0].id));
            setModalSelectedPartner((prev) =>
              validPartnerIds.has(prev) ? prev : mappedMovements[0].id
            );
            setReturnPartner((prev) =>
              validPartnerIds.has(prev) ? prev : mappedMovements[0].id
            );
            setMovementPartnerId((prev) =>
              validPartnerIds.has(prev) ? prev : mappedMovements[0].id
            );
          } else {
            setIssuePartner('');
            setModalSelectedPartner('');
            setReturnPartner('');
            setMovementPartnerId('');
          }
        }
      }
      const { auditFilter: af, ledgerPage: lp, ledgerPartnerId: lpid } = ledgerParamsRef.current;
      await fetchLedgerData(af, lp, lpid, isCancelled);
    } catch (err) {
      console.warn('Could not load inventory data from database:', err);
    } finally {
      if (!isCancelled?.()) setIsLoadingPartners(false);
    }
  };

  // Re-fetch audit ledger when filter, partner, or page changes
  useEffect(() => {
    let ignore = false;
    void Promise.resolve().then(() => {
      if (!ignore) {
        return fetchLedgerData(auditFilter, ledgerPage, ledgerPartnerId, () => ignore);
      }
    });
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auditFilter, ledgerPage, ledgerPartnerId, activeDepotCode]);

  // Fetch live depot inventory & partner movements from database on mount and branch change
  useEffect(() => {
    let ignore = false;
    void Promise.resolve().then(() => {
      if (!ignore) {
        return refreshInventoryData(() => ignore);
      }
    });
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDepotCode, selectedBranch]);

  /**
   * Shared helper to persist filled cylinder issuance (Quick Issue & Record Cylinder Issue modal)
   * atomically via POST /api/inventory/handover and refresh live depot + partner custody state.
   */
  const executeIssueToPartner = async (
    partnerIdOrLabel: string,
    items: Array<{ productKey: string; qty: number }>,
    notes?: string
  ): Promise<boolean> => {
    const selectedPartner =
      movements.find((m) => m.id === partnerIdOrLabel) ||
      movements.find(
        (m) =>
          partnerIdOrLabel.includes(m.name) || partnerIdOrLabel.includes(m.code)
      );

    if (!selectedPartner) {
      triggerToast('Please select a valid delivery partner.');
      return false;
    }

    const validItems = items
      .filter((i) => i.qty > 0)
      .map((i) => {
        const matchedProduct =
          depotProducts.find((p) => p.productId === i.productKey) ||
          depotProducts.find(
            (p) =>
              p.label.toLowerCase() === i.productKey.toLowerCase() ||
              p.code.toLowerCase() === i.productKey.toLowerCase()
          );
        return {
          productId: matchedProduct?.productId || (i.productKey || undefined),
          productCode: matchedProduct?.code || i.productKey,
          filledQuantity: i.qty,
          emptyQuantity: 0,
        };
      });

    if (validItems.length === 0) {
      triggerToast('Please specify at least 1 cylinder to issue.');
      return false;
    }

    try {
      const res = await fetch('/api/inventory/handover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          depotCode: activeDepotCode,
          partnerId: selectedPartner.id,
          partnerCode: selectedPartner.code,
          transferType: 'LOAD_VEHICLE',
          notes: notes?.trim() || 'Gate pass cylinder issue from depot',
          items: validItems,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        triggerToast(data?.error?.message || data?.message || 'Failed to record cylinder issue.');
        return false;
      }

      const totalIssued = validItems.reduce((sum, i) => sum + i.filledQuantity, 0);
      const transferCode = data.data?.transfer?.transferCode || `#GP-${Date.now().toString().slice(-4)}`;

      setAuditRecords((prev) => [
        {
          id: data.data?.transfer?.id || `a-${Date.now()}`,
          ref: transferCode,
          dateTime: 'Just Now',
          type: 'Issue to Partner',
          condition: 'FILLED',
          quantity: `${totalIssued} units`,
          source: 'Depot Bay A',
          destination: `${selectedPartner.name} (${selectedPartner.code})`,
          recordedBy: 'Agency Admin',
          status: 'COMPLETED',
        },
        ...prev,
      ]);

      await refreshInventoryData();
      triggerToast(
        `Gate Pass ${transferCode} issued: ${totalIssued} filled cylinders dispatched to ${selectedPartner.name}.`
      );
      return true;
    } catch (err) {
      console.error('Error issuing cylinders:', err);
      triggerToast('Network error while recording cylinder issue.');
      return false;
    }
  };

  const handleCommitCylinderIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (issuingModal) return;
    setIssuingModal(true);
    try {
      const ok = await executeIssueToPartner(
        modalSelectedPartner,
        issueCylinderItems.map((item) => ({
          productKey: item.size,
          qty: parseInt(item.quantity, 10) || 0,
        })),
        gatePassNotes
      );
      if (ok) {
        setGatePassNotes('');
        setShowRecordCylinderIssueModal(false);
      }
    } finally {
      setIssuingModal(false);
    }
  };

  const inventoryStats = (() => {
    const totalFilled = stockItems
      .filter((s) => s.state === 'FILLED')
      .reduce((sum, s) => sum + (s.availableQuantity || 0), 0);

    const totalEmpty = stockItems
      .filter((s) => s.state === 'EMPTY')
      .reduce((sum, s) => sum + (s.availableQuantity || 0), 0);

    const partnerFilled = movements.reduce(
      (sum, m) => sum + (m.currentFilled || 0),
      0
    );
    const partnerEmpty = movements.reduce(
      (sum, m) => sum + (m.currentEmpty || 0),
      0
    );
    const totalPartnerTransit = partnerFilled + partnerEmpty;
    const totalIssuedToday = movements.reduce(
      (sum, m) => sum + (m.filledIssued || 0),
      0
    );
    const partnersInField = movements.filter((m) => m.status === 'In Field').length;

    const lowStockCount = stockItems.filter(
      (s) => s.state === 'FILLED' && s.availableQuantity < 20
    ).length;

    let safetyStatus = 'No Stock (Awaiting Inward Entry)';
    let safetyColor = 'text-amber-600 bg-amber-50';
    if (totalFilled > 100) {
      safetyStatus = 'Well Stocked';
      safetyColor = 'text-emerald-600 bg-emerald-50';
    } else if (totalFilled > 0) {
      safetyStatus = 'Adequate';
      safetyColor = 'text-blue-600 bg-blue-50';
    }

    return {
      totalFilled,
      totalEmpty,
      partnerFilled,
      partnerEmpty,
      totalPartnerTransit,
      totalIssuedToday,
      partnersInField,
      lowStockCount,
      safetyStatus,
      safetyColor,
    };
  })();

  const triggerToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(null), 3000);
  };

  // Filtered Stock Items
  const filteredStock = useMemo(() => {
    if (stockCategoryFilter === 'All') return stockItems;
    return stockItems.filter((item) => item.category === stockCategoryFilter);
  }, [stockItems, stockCategoryFilter]);

  // Filtered Audit Records
  const filteredAudit = (() => {
    if (auditFilter === 'All') return auditRecords;
    if (auditFilter === 'Issues') return auditRecords.filter((a) => a.type === 'Issue to Partner');
    if (auditFilter === 'Returns') return auditRecords.filter((a) => a.type === 'Empty Return');
    if (auditFilter === 'Plant') return auditRecords.filter((a) => a.type === 'Dispatch to Plant');
    if (auditFilter === 'Refills') return auditRecords.filter((a) => a.type === 'Refill Arrival');
    return auditRecords;
  })();

  // Quick Issue Submit
  const handleQuickIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (issuingQuick) return;
    setIssuingQuick(true);
    try {
      await executeIssueToPartner(
        issuePartner,
        quickIssueRows.map((r) => ({ productKey: r.type, qty: r.qty })),
        'Quick Issue Card gate transfer'
      );
    } finally {
      setIssuingQuick(false);
    }
  };

  // Record Empty Return Submit
  const handleEmptyReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (returningEmpty) return;

    const qtyNum = parseInt(returnQty, 10) || 0;
    if (qtyNum <= 0) {
      triggerToast('Please specify returned empty cylinder quantity.');
      return;
    }

    const selectedPartner = movements.find((m) => m.id === returnPartner);
    if (!selectedPartner) {
      triggerToast('Please select a valid returning delivery partner.');
      return;
    }

    const matchedProduct =
      depotProducts.find((p) => p.productId === returnProductId) || depotProducts[0];
    if (!matchedProduct) {
      triggerToast('No cylinder product available to record return.');
      return;
    }

    setReturningEmpty(true);
    try {
      const res = await fetch('/api/inventory/handover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          depotCode: activeDepotCode,
          partnerId: selectedPartner.id,
          partnerCode: selectedPartner.code,
          transferType: 'UNLOAD_VEHICLE',
          notes:
            inspectionRemarks.trim() ||
            `Depot gate empty check-in${inspectionChecked ? ' (valve & cap verified)' : ''}`,
          items: [
            {
              productId: matchedProduct.productId,
              productCode: matchedProduct.code,
              filledQuantity: 0,
              emptyQuantity: qtyNum,
            },
          ],
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        triggerToast(
          data?.error?.message || data?.message || 'Failed to record empty cylinder return.'
        );
        return;
      }

      const transferCode =
        data.data?.transfer?.transferCode ||
        `#MV-${(auditRecords.length + 1).toString().padStart(6, '0')}`;

      setAuditRecords((prev) => [
        {
          id: data.data?.transfer?.id || `a-${prev.length + 1}`,
          ref: transferCode,
          dateTime: 'Just Now',
          type: 'Empty Return',
          condition: 'EMPTY',
          quantity: `+${qtyNum} units`,
          source: `${selectedPartner.name} (${selectedPartner.code})`,
          destination: 'Depot Yard Empties',
          recordedBy: 'Agency Admin',
          status: 'COMPLETED',
        },
        ...prev,
      ]);

      await refreshInventoryData();
      triggerToast(
        `Empty cylinder receipt ${transferCode} confirmed: ${qtyNum} units from ${selectedPartner.name}.`
      );
    } catch (err) {
      console.error('Error recording empty return:', err);
      triggerToast('Network error while recording empty cylinder return.');
    } finally {
      setReturningEmpty(false);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    const headers = ['Ref #', 'Date Time', 'Type', 'Condition', 'Quantity', 'Source', 'Destination', 'Recorded By', 'Status'];
    const rows = auditRecords.map((a) => [
      a.ref,
      a.dateTime,
      a.type,
      a.condition,
      a.quantity,
      a.source,
      a.destination,
      a.recordedBy,
      a.status,
    ]);
    downloadCsv('supergas_inventory_ledger.csv', headers, rows);
    triggerToast('Exported Inventory Ledger CSV!');
  };

  const handleExportPartnerCustodyCSV = () => {
    const headers = ['Partner Name', 'Code', 'Route', 'Filled Units', 'Empty Units', 'Total Held'];
    const rows = movements.map((m) => [
      m.name,
      m.code,
      m.route,
      m.currentFilled,
      m.currentEmpty,
      m.currentFilled + m.currentEmpty,
    ]);
    downloadCsv('supergas_partner_custody.csv', headers, rows);
    triggerToast('Exported Partner Custody CSV!');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex text-slate-800 font-sans antialiased">
      {/* 1. Left Sidebar Navigation */}
      <AdminSidebar className="sticky top-0 h-screen z-30 border-r border-slate-200/90 rounded-none shrink-0" />

      {/* 2. Main Scrollable Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="h-16 bg-white border-b border-slate-200/90 px-6 flex items-center justify-between sticky top-0 z-20">
          {/* Breadcrumbs */}
          <div className="flex items-center gap-2 text-xs">
            <span className="w-4 h-4 rounded-full bg-[#E81B24] inline-block shrink-0"></span>
            <Link href="/admin" className="text-slate-500 hover:text-slate-800 font-medium transition">
              Dashboard
            </Link>
            <span className="text-slate-400">/</span>
            <span className="text-slate-900 font-extrabold">Inventory</span>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-3.5">
            <span className="inline-flex items-center gap-1.5 bg-[#DCFCE7] text-[#16A34A] text-xs font-bold px-3 py-1 rounded-full shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-[#16A34A] animate-pulse"></span>
              <span>Agency: Operational</span>
            </span>

            <Link
              href="/admin/settlements"
              className="relative p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              title="Pending Settlements & Alerts"
            >
              <Bell className="w-4 h-4" />
            </Link>

            <AdminProfileBranchMenu displayName={currentUser.name} />
          </div>
        </header>

        {/* Main Content Body */}
        <main className="p-6 sm:p-8 space-y-6 max-w-[1600px] w-full mx-auto">
          {/* Header Title Bar */}
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                  Inventory Management
                </h1>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-800 text-xs font-semibold border border-blue-100">
                  <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>
                    Depot Location: {depotInfo.name}, {depotInfo.city} ({depotInfo.code})
                  </span>
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 font-medium max-w-3xl">
                Manage cylinder stock flow across agency warehouse, active partner custody, buffer pools, and live reconciliation logs.
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleExportCSV}
                className="bg-white border border-slate-200/90 hover:bg-slate-50 active:scale-98 text-slate-800 font-bold text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-2xs transition flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-600 stroke-[2.2]" />
                <span>Export Ledger</span>
              </button>

              {can('inventory.movements') && (
                <button
                  type="button"
                  onClick={() => setShowStockMovementModal(true)}
                  className="bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-bold text-xs sm:text-sm px-4.5 py-2.5 rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>Record Stock Movement</span>
                </button>
              )}
            </div>
          </div>

          {/* Critical Warning Alert Banner */}
          {showAlertBanner && inventoryStats.lowStockCount > 0 && (
            <div className="bg-[#FEF2F2] border border-red-200 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xs animate-in fade-in duration-200">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5">
                  <AlertTriangle className="w-5 h-5 stroke-[2.2]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-red-950">
                    Low Stock Level Alert: {inventoryStats.lowStockCount} Cylinder Category Below Threshold
                  </h3>
                  <p className="text-xs text-red-700 font-medium mt-0.5">
                    Depot stock is running low. Please schedule an inward bottling plant delivery.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0 self-end md:self-auto">
                {can('inventory.movements') && (
                  <button
                    type="button"
                    onClick={() => setShowStockMovementModal(true)}
                    className="bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-bold text-xs px-4 py-2 rounded-xl shadow-xs transition cursor-pointer"
                  >
                    Record Stock Inward
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAlertBanner(false)}
                  className="text-xs font-bold text-red-800 hover:text-red-950 hover:underline px-2 py-1 transition cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* 4 Primary Top KPI Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1 */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Filled Cylinders Available
                </span>
                <div className="w-8 h-8 rounded-full bg-red-50 text-[#BC0118] flex items-center justify-center">
                  <Flame className="w-4 h-4 stroke-[2.2]" />
                </div>
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-black text-slate-900 tracking-tight">{inventoryStats.totalFilled}</span>
                  <span className="text-xs font-bold text-slate-400">units</span>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-0.5">Available in warehouse</p>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium">Safety Stock Status:</span>
                <span className={`font-bold px-2 py-0.5 rounded-md ${inventoryStats.safetyColor}`}>
                  {inventoryStats.safetyStatus}
                </span>
              </div>
            </div>

            {/* Card 2 */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Empty Cylinders at Agency
                </span>
                <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                  <RotateCcw className="w-4 h-4 stroke-[2.2]" />
                </div>
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-black text-slate-900 tracking-tight">{inventoryStats.totalEmpty}</span>
                  <span className="text-xs font-bold text-slate-400">units</span>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-0.5">Available at depot ready to refill</p>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium">Return to Bottling Plant:</span>
                <span className="font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                  {inventoryStats.totalEmpty} units
                </span>
              </div>
            </div>

            {/* Card 3 */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Cylinders with Delivery Partners
                </span>
                <span className="text-[10px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md">
                  In Transit
                </span>
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-black text-slate-900 tracking-tight">{inventoryStats.totalPartnerTransit}</span>
                  <span className="text-xs font-bold text-slate-400">units</span>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-0.5">Currently in partner custody</p>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium">Custody Breakdown:</span>
                <span className="font-bold text-slate-700">{inventoryStats.partnerFilled} Filled | {inventoryStats.partnerEmpty} Empty</span>
              </div>
            </div>

            {/* Card 4 */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Low Stock Alerts
                </span>
                <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md">
                  {inventoryStats.lowStockCount > 0 ? 'At Reserve' : 'Normal'}
                </span>
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className={`text-3xl font-black tracking-tight ${inventoryStats.lowStockCount > 0 ? 'text-red-600' : 'text-slate-900'}`}>
                    {inventoryStats.lowStockCount} Active Alert{inventoryStats.lowStockCount !== 1 ? 's' : ''}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  {inventoryStats.lowStockCount > 0 ? 'Cylinders below safety floor threshold' : 'All cylinder types within normal levels'}
                </p>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium">Status:</span>
                <span className={`font-extrabold ${inventoryStats.lowStockCount > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                  {inventoryStats.lowStockCount > 0 ? 'Action Required' : 'Optimal Reserve'}
                </span>
              </div>
            </div>
          </div>

          {/* Workflow Section: Left (Fast Warehouse Issue) vs Right (Quick Issue Card) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Box: Fast Warehouse Cylinder Issue */}
            <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-5">
              <div className="flex items-start justify-between flex-wrap gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Fast Warehouse Cylinder Issue
                  </h2>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Record fast dispatch from warehouse to delivery partners
                  </p>
                </div>
                {can('inventory.handover') && (
                  <button
                    type="button"
                    onClick={() => setShowRecordCylinderIssueModal(true)}
                    className="bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-bold text-xs px-3.5 py-2 rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Record Cylinder Issue</span>
                  </button>
                )}
              </div>

              {/* 3 Sub-stat counters */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block tracking-wider">
                    Total Issued Today
                  </span>
                  <div className="flex items-baseline gap-1">
                    <span className="text-xl font-black text-slate-900">
                      {inventoryStats.totalIssuedToday} units
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-medium block">
                    Dispatched with partners
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block tracking-wider">
                    Partners in Field
                  </span>
                  <div className="flex items-baseline gap-1">
                    <span className="text-xl font-black text-slate-900">
                      {inventoryStats.partnersInField} partner{inventoryStats.partnersInField === 1 ? '' : 's'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-medium block">
                    Currently active routes
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block tracking-wider">
                    In Transit Inventory
                  </span>
                  <div className="flex items-baseline gap-1">
                    <span className="text-xl font-black text-slate-900">
                      {inventoryStats.totalPartnerTransit} units
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-medium block">
                    Currently in partner vans
                  </span>
                </div>
              </div>

              {/* Active Delivery Partners Status */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-700 block">
                  Active Delivery Partners Status:
                </span>
                {movements.length === 0 ? (
                  <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50 text-center text-xs text-slate-500 font-medium">
                    {isLoadingPartners
                      ? 'Loading active delivery partners...'
                      : 'No delivery partners found for this branch.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {movements.map((partner) => (
                      <div
                        key={partner.id}
                        className="p-2.5 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-1 text-center"
                      >
                        <span className="text-xs font-bold text-slate-900 block truncate">
                          {partner.name}
                        </span>
                        <span
                          className={`text-[11px] font-bold block ${
                            partner.currentFilled > 0 ? 'text-red-600' : 'text-slate-500'
                          }`}
                        >
                          {partner.currentFilled} Filled{' '}
                          <span className="text-blue-600">· {partner.currentEmpty} Empty</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Bottom Info Banner */}
              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2 text-slate-600 font-medium">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 stroke-[2.2] shrink-0" />
                  <span>All issues digitally signed via delivery partner custody handshake</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById('partner-custody-matrix')
                      ?.scrollIntoView({ behavior: 'smooth' })
                  }
                  className="text-xs font-bold text-red-700 hover:text-red-900 hover:underline cursor-pointer shrink-0"
                >
                  Live Custody Summary &gt;
                </button>
              </div>
            </div>

            {/* Right Box: Quick Issue Card (Gate Pass Generator - Exact Figma Design) */}
            <div className="lg:col-span-5 bg-white rounded-[24px] p-7 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
              <div>
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-[#FEECEC] flex items-center justify-center shrink-0">
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="#BC0118"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="3" y="4" width="18" height="17" rx="3" />
                        <path d="M10 12h7" />
                        <path d="m14 9 3 3-3 3" />
                      </svg>
                    </div>
                    <div>
                      <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-snug">
                        Quick Issue Card
                      </h2>
                      <p className="text-xs sm:text-[13px] text-slate-500 font-medium mt-0.5">
                        Floor Custody Gate Transfer
                      </p>
                    </div>
                  </div>

                  <span className="text-xs font-bold text-[#4B6B94] bg-[#EEF3FB] px-3 py-1.5 rounded-lg shrink-0 tracking-wider">
                    GATE-PASS (AUTO)
                  </span>
                </div>

                <div className="border-b border-slate-200/80 my-5" />

                <form onSubmit={handleQuickIssueSubmit} className="space-y-4">
                  {/* Field 1: SELECT DELIVERY PARTNER */}
                  <div>
                    <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                      Select Delivery Partner
                    </label>
                    <div className="relative">
                      <select
                        value={issuePartner}
                        onChange={(e) => setIssuePartner(e.target.value)}
                        className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-10 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                      >
                        {movements.length === 0 ? (
                          <option value="">
                            {isLoadingPartners ? 'Loading partners...' : 'No partners available'}
                          </option>
                        ) : (
                          movements.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.code}) · {m.route}
                            </option>
                          ))
                        )}
                      </select>
                      <ChevronDown className="w-5 h-5 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                    </div>
                  </div>

                  {/* Section 2: 3-Column Custody Strip Box */}
                  {(() => {
                    const selectedQuickPartner = movements.find((m) => m.id === issuePartner);
                    return (
                      <div className="bg-[#F1F4FA] rounded-2xl p-4 sm:p-5 grid grid-cols-3 gap-2">
                        <div>
                          <span className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                            Agency Filled
                          </span>
                          <span className="text-sm sm:text-base font-extrabold text-[#047857] block">
                            {inventoryStats.totalFilled} units ready
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                            Partner Custody
                          </span>
                          <span className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight block">
                            {selectedQuickPartner?.currentFilled ?? 0} Filled ·{' '}
                            {selectedQuickPartner?.currentEmpty ?? 0}
                            <br />
                            Empty
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1 text-right leading-tight">
                            Today&apos;s Prev
                            <br />
                            Issued
                          </span>
                          <span className="text-sm sm:text-base font-extrabold text-[#BC0118] text-right block mt-0.5">
                            {selectedQuickPartner?.filledIssued ?? 0} units
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Cylinder Rows */}
                  <div className="space-y-3.5">
                    {quickIssueRows.map((row) => (
                      <div key={row.id} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                            Cylinder Type
                          </label>
                          <div className="relative">
                            <select
                              value={row.type}
                              onChange={(e) => handleUpdateQuickIssueRow(row.id, 'type', e.target.value)}
                              className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-10 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer truncate"
                            >
                              {depotProducts.length > 0 ? (
                                depotProducts.map((prod) => (
                                  <option key={prod.productId} value={prod.productId}>
                                    {prod.label} ({prod.filled} ready)
                                  </option>
                                ))
                              ) : (
                                <>
                                  <option value="14.2 kg Domestic (Red)">14.2 kg Domestic (Red)</option>
                                  <option value="19.5 kg Commercial (Red)">19.5 kg Commercial (Red)</option>
                                  <option value="47.5 kg Industrial (Blue)">47.5 kg Industrial (Blue)</option>
                                </>
                              )}
                            </select>
                            <ChevronDown className="w-5 h-5 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                              Filled Cylinders Issued
                            </label>
                            {quickIssueRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveQuickIssueRow(row.id)}
                                className="text-[11px] font-semibold text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                          <div className="bg-[#F1F4FA] rounded-2xl px-5 py-3.5 flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateQuickIssueRow(row.id, 'qty', Math.max(0, row.qty - 1))
                              }
                              className="text-slate-900 font-extrabold text-xl hover:text-red-600 p-1 cursor-pointer transition select-none"
                            >
                              −
                            </button>
                            <span className="text-base sm:text-lg font-extrabold text-slate-900">
                              {row.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateQuickIssueRow(row.id, 'qty', row.qty + 1)}
                              className="text-slate-900 font-extrabold text-xl hover:text-red-600 p-1 cursor-pointer transition select-none"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Add Cylinder Type Button */}
                  <button
                    type="button"
                    onClick={handleAddQuickIssueRow}
                    className="w-full bg-[#F1F4FA] hover:bg-slate-200 active:scale-98 text-slate-900 font-bold text-sm sm:text-base py-3.5 rounded-2xl flex items-center justify-center gap-2.5 transition cursor-pointer my-2"
                  >
                    <PlusCircle className="w-5 h-5 text-slate-900 stroke-[2]" />
                    <span>Add Cylinder Type</span>
                  </button>

                  <p className="text-xs sm:text-[13px] italic text-slate-500 font-medium leading-relaxed">
                    * Gate handover requires driver physical signature upon loading into delivery three-wheeler/van.
                  </p>

                  {/* Confirm & Issue Gate Pass Button */}
                  <button
                    type="submit"
                    disabled={issuingQuick || !can('inventory.handover')}
                    className="w-full bg-[#BC0118] hover:bg-red-800 disabled:opacity-60 disabled:cursor-not-allowed active:scale-98 text-white font-bold text-sm sm:text-base py-4 rounded-2xl shadow-xs transition flex items-center justify-center gap-2.5 cursor-pointer mt-2"
                  >
                    <Printer className="w-5 h-5 text-white stroke-[2.2]" />
                    <span>{issuingQuick ? 'Issuing Gate Pass...' : 'Confirm & Issue Gate Pass'}</span>
                  </button>
                </form>
              </div>

              {/* Bottom footer */}
              <div>
                <div className="border-b border-slate-200/80 my-4" />
                <div className="flex items-center justify-between text-xs sm:text-[13px] pt-0.5">
                  <span className="text-slate-500 font-medium">
                    Authorized Officer: {currentUser.name}
                  </span>
                  <span className="text-[#047857] font-bold">Strict Filled Issue Only</span>
                </div>
              </div>
            </div>
          </div>

          {/* Today's Cylinder Movements Table Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Today&apos;s Cylinder Movements</h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Track individual delivery partner movements, dispatches, and returns for operations today
                </p>
              </div>
              <span className="text-xs text-slate-400 font-bold">
                Viewing {movements.length} Active Delivery Partner{movements.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[1100px]">
                <thead>
                  <tr className="border-b border-slate-200/80 text-[10px] font-bold uppercase text-slate-400 tracking-wider bg-slate-50/50">
                    <th className="py-3.5 pl-6 min-w-[170px]">Delivery Partner</th>
                    <th className="py-3.5 text-center min-w-[110px]">Filled Cylinders Issued</th>
                    <th className="py-3.5 text-center min-w-[110px]">Filled Cylinders Returned</th>
                    <th className="py-3.5 text-center min-w-[130px]">
                      Empty Cylinders Collected (Customer)
                    </th>
                    <th className="py-3.5 text-center min-w-[130px]">
                      Empty Cylinders Deposited (Depot)
                    </th>
                    <th className="py-3.5 text-center min-w-[110px]">Current Field Custody</th>
                    <th className="py-3.5 text-center min-w-[110px]">Current Empty Custody</th>
                    <th className="py-3.5 text-center min-w-[110px]">Last Dispatch Time</th>
                    <th className="py-3.5 text-center pr-6 min-w-[140px]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-4 pl-6">
                        <span className="font-extrabold text-slate-900 block text-xs">{m.name}</span>
                        <span className="text-[11px] text-slate-400 font-medium block">
                          {m.code} · {m.route}
                        </span>
                      </td>
                      <td className="py-4 text-center font-bold text-slate-900">{m.filledIssued}</td>
                      <td className="py-4 text-center font-bold text-slate-500">{m.filledReturned}</td>
                      <td className="py-4 text-center font-bold text-slate-900">{m.emptyCollected}</td>
                      <td className="py-4 text-center font-bold text-slate-500">{m.emptyDeposited}</td>
                      <td className="py-4 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded-md text-xs font-bold bg-red-100 text-red-700">
                          {m.currentFilled} Filled
                        </span>
                      </td>
                      <td className="py-4 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded-md text-xs font-bold bg-blue-100 text-blue-700">
                          {m.currentEmpty} empty
                        </span>
                      </td>
                      <td className="py-4 text-center text-slate-600 font-medium">{m.lastDispatch}</td>
                      <td className="py-4 text-center pr-6">
                        {m.status === 'Not Started' && can('inventory.handover') ? (
                          <button
                            type="button"
                            onClick={() => {
                              setIssuePartner(m.id);
                              triggerToast(`Ready to issue cylinders to ${m.name}`);
                            }}
                            className="bg-[#BC0118] hover:bg-red-800 text-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-2xs transition cursor-pointer"
                          >
                            Issue Cylinders
                          </button>
                        ) : (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewPartnerDetails(m)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
                            >
                              View Details
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setLedgerPartnerId(m.id);
                                setAuditFilter('All');
                                setLedgerPage(1);
                                document
                                  .getElementById('audit-ledger-section')
                                  ?.scrollIntoView({ behavior: 'smooth' });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
                            >
                              History
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Agency Stock Master Inventory Table */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Agency Stock</h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Master stock level and reserve capacity breakdown at the agency
                </p>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                {(['All', 'Commercial', 'Domestic', 'Industrial'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setStockCategoryFilter(cat)}
                    className={`text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      stockCategoryFilter === cat
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat === 'All' ? 'All Types' : `${cat} Only`}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[1100px]">
                <thead>
                  <tr className="border-b border-slate-200/80 text-[10px] font-bold uppercase text-slate-400 tracking-wider bg-slate-50/50">
                    <th className="py-3.5 pl-6 min-w-[170px]">Cylinder Type &amp; Size</th>
                    <th className="py-3.5 min-w-[90px]">State</th>
                    <th className="py-3.5 text-center min-w-[100px]">Opening Balance</th>
                    <th className="py-3.5 text-center min-w-[100px]">Stock Received</th>
                    <th className="py-3.5 text-center min-w-[110px]">Issued to Partners</th>
                    <th className="py-3.5 text-center min-w-[120px]">Returned by Partners</th>
                    <th className="py-3.5 text-center min-w-[120px]">Physical Adjustments</th>
                    <th className="py-3.5 text-center min-w-[110px]">Available Quantity</th>
                    <th className="py-3.5 text-center min-w-[120px]">Minimum Reserve Level</th>
                    <th className="py-3.5 text-center min-w-[100px]">Status</th>
                    <th className="py-3.5 text-center pr-6 min-w-[130px]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStock.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-4 pl-6 font-extrabold text-slate-900">{s.type}</td>
                      <td className="py-4">
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded ${
                            s.state === 'FILLED' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {s.state}
                        </span>
                      </td>
                      <td className="py-4 text-center font-bold text-slate-900">{s.openingBalance}</td>
                      <td className="py-4 text-center font-bold text-emerald-600">
                        {s.stockReceived > 0 ? `+${s.stockReceived}` : s.stockReceived}
                      </td>
                      <td className="py-4 text-center font-bold text-red-600">
                        {s.issuedToPartners !== 0 ? s.issuedToPartners : '--'}
                      </td>
                      <td className="py-4 text-center font-bold text-emerald-600">
                        {s.returnedByPartners > 0 ? `+${s.returnedByPartners}` : '--'}
                      </td>
                      <td className="py-4 text-center text-slate-500 font-bold">{s.adjustments}</td>
                      <td className="py-4 text-center">
                        <span
                          className={`font-black text-sm ${
                            s.status === 'Low Stock' ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {s.availableQuantity}
                        </span>
                        <span className="text-[10px] text-slate-400 block font-medium">units</span>
                      </td>
                      <td className="py-4 text-center text-slate-600 font-medium">{s.minReserveLevel}</td>
                      <td className="py-4 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            s.status === 'Low Stock'
                              ? 'bg-red-100 text-red-700'
                              : s.status === 'Healthy'
                              ? 'bg-emerald-100 text-emerald-700'
                              : s.status === 'Adequate'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="py-4 text-center pr-6">
                        {!can('inventory.movements') ? (
                          <span className="text-[11px] font-medium text-slate-400">View only</span>
                        ) : s.state === 'FILLED' ? (
                          <button
                            type="button"
                            onClick={() => {
                              const matchedProd = depotProducts.find((p) => p.label === s.type);
                              if (matchedProd) setRefillProductId(matchedProd.productId);
                              setShowRefillModal(true);
                            }}
                            className={`text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer ${
                              s.status === 'Low Stock'
                                ? 'bg-[#BC0118] text-white hover:bg-red-800'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                            }`}
                          >
                            {s.status === 'Low Stock' ? 'Stock Refill' : '+ Quick Refill'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const matchedProd = depotProducts.find((p) => p.label === s.type);
                              setMovementCategory('Dispatch Empty Cylinders to Plant');
                              setCylinderItems([
                                {
                                  id: 'c-plant-1',
                                  size: matchedProd?.productId || '',
                                  state: 'Empty (Awaiting Refill)',
                                  quantity: String(Math.max(1, s.availableQuantity)),
                                  price: '',
                                },
                              ]);
                              setShowStockMovementModal(true);
                            }}
                            className="text-xs font-bold px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                          >
                            Dispatch to Plant
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-4 px-6 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-600 font-medium">
                <ShieldCheck className="w-4 h-4 text-emerald-600 stroke-[2.2]" />
                <span>Daily physical audit verified by Plant Manager at 06:00 AM</span>
              </div>
              <span className="text-[11px] font-bold text-red-600">
                * Threshold auto-alert: 14.2 KG Domestic - 100 below min reserve
              </span>
            </div>
          </div>

          {/* Two Cards Section: Left (Partner Custody Matrix) vs Right (Record Empty Cylinder Return) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Partner Custody Matrix */}
            <div
              id="partner-custody-matrix"
              className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-4"
            >
              <div className="flex items-start justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-red-100 text-[#BC0118] flex items-center justify-center font-bold">
                    <Truck className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">Partner Custody Matrix</h3>
                    <p className="text-[11px] text-slate-400 font-medium">
                      Live distribution of cylinders currently assigned to partners
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExportPartnerCustodyCSV}
                  className="text-xs font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                >
                  Download Audit CSV
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                      <th className="py-2.5">Partner Name</th>
                      <th className="py-2.5 text-center">Filled Units</th>
                      <th className="py-2.5 text-center">Empty Units</th>
                      <th className="py-2.5 text-center">Total Held</th>
                      <th className="py-2.5 text-right">Safety Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {movements.map((p) => {
                      const totalHeld = p.currentFilled + p.currentEmpty;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/50">
                          <td className="py-3 font-bold text-slate-900">
                            {p.name} ({p.code})
                          </td>
                          <td className="py-3 text-center font-bold text-red-600">{p.currentFilled}</td>
                          <td className="py-3 text-center font-bold text-blue-600">{p.currentEmpty}</td>
                          <td className="py-3 text-center font-black text-slate-900">{totalHeld}</td>
                          <td className="py-3 text-right">
                            {p.status === 'Not Started' ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                Not in Field
                              </span>
                            ) : p.currentFilled === 0 ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                                Safe / Empty
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                                Safe Custody
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl text-xs flex items-center justify-between">
                <span className="text-slate-500 font-medium text-[11px]">
                  Delivery partners must return all empty cylinders to depot custody prior to end-of-shift reconciliation.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAuditFilter('Issues');
                    setLedgerPartnerId('');
                    setLedgerPage(1);
                    document
                      .getElementById('audit-ledger-section')
                      ?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="text-xs font-bold text-red-700 hover:underline shrink-0 ml-2 cursor-pointer"
                >
                  Handover Logs by Shift &gt;
                </button>
              </div>
            </div>

            {/* Right: Record Empty Cylinder Return (Exact Figma Design) */}
            <div className="lg:col-span-6 bg-white rounded-[24px] p-7 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
              <div>
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-[#EEF2FB] flex items-center justify-center shrink-0">
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="#BC0118"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="3" y="4" width="18" height="17" rx="3" />
                        <path d="M12 9v6" />
                        <path d="m9 12 3 3 3-3" />
                      </svg>
                    </div>
                    <div>
                      <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-snug">
                        Record Empty Cylinder<br />Return
                      </h3>
                      <p className="text-xs sm:text-[13px] text-slate-500 font-medium mt-1">
                        Depot gate empty check-in
                      </p>
                    </div>
                  </div>

                  <div className="bg-[#6EF796] text-slate-900 font-bold text-xs px-3.5 py-1.5 rounded-xl text-left leading-tight shrink-0 shadow-2xs">
                    <div>Ledger Audit</div>
                    <div>Inflow</div>
                  </div>
                </div>

                <div className="border-b border-slate-200/80 my-5" />

                <form onSubmit={handleEmptyReturnSubmit} className="space-y-4">
                  {/* Field 1: RETURNING DELIVERY PARTNER */}
                  <div>
                    <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                      Returning Delivery Partner
                    </label>
                    <div className="relative">
                      <select
                        value={returnPartner}
                        onChange={(e) => setReturnPartner(e.target.value)}
                        className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-10 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                      >
                        {movements.length === 0 ? (
                          <option value="">
                            {isLoadingPartners ? 'Loading partners...' : 'No partners available'}
                          </option>
                        ) : (
                          movements.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.code}) · Expected Empties: {m.currentEmpty} units
                            </option>
                          ))
                        )}
                      </select>
                      <ChevronDown className="w-5 h-5 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                    </div>
                  </div>

                  {/* Cylinder Type */}
                  <div>
                    <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                      Cylinder Type
                    </label>
                    <div className="relative">
                      <select
                        value={returnProductId}
                        onChange={(e) => setReturnProductId(e.target.value)}
                        className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-10 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                      >
                        {depotProducts.length === 0 ? (
                          <option value="">Loading cylinder types...</option>
                        ) : (
                          depotProducts.map((prod) => (
                            <option key={prod.productId} value={prod.productId}>
                              {prod.label}
                            </option>
                          ))
                        )}
                      </select>
                      <ChevronDown className="w-5 h-5 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                    </div>
                  </div>

                  {/* Row 2: EXPECTED EMPTY CUSTODY & EMPTY RETURN QTY */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                        Expected Empty Custody
                      </label>
                      <div className="w-full bg-[#F1F4FA] rounded-2xl py-3.5 px-4 text-center text-slate-600 font-medium text-base sm:text-lg flex items-center justify-center">
                        {movements.find((m) => m.id === returnPartner)?.currentEmpty ?? 0} units
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                        Empty Return Qty
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={returnQty}
                        onChange={(e) => setReturnQty(e.target.value)}
                        className="w-full bg-[#F1F4FA] rounded-2xl py-3.5 px-4 text-center text-slate-900 font-extrabold text-xl focus:outline-none focus:ring-2 focus:ring-red-500/20"
                      />
                    </div>
                  </div>

                  {/* Field 3: RECEIVER NOTES & DEFECT INSPECTION */}
                  <div>
                    <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                      Receiver Notes &amp; Defect Inspection
                    </label>
                    <input
                      type="text"
                      value={inspectionRemarks}
                      onChange={(e) => setInspectionRemarks(e.target.value)}
                      placeholder="All seals checked; zero tare-weight valve leakages"
                      className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 text-sm sm:text-base font-normal text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    />
                  </div>

                  {/* Field 4: Physical verification checkbox banner */}
                  <div
                    onClick={() => setInspectionChecked(!inspectionChecked)}
                    className="bg-[#F1F4FA] rounded-2xl p-4 flex items-start gap-3.5 cursor-pointer select-none"
                  >
                    <div
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 mt-0.5 transition ${
                        inspectionChecked ? 'bg-[#BC0118]' : 'bg-white border border-slate-300'
                      }`}
                    >
                      {inspectionChecked && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                    </div>
                    <span className="text-xs sm:text-[13px] font-medium text-slate-700 leading-snug">
                      Physically verified zero tare-weight valve defect &amp; safety cap locked
                    </span>
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={returningEmpty || !can('inventory.handover')}
                    className="w-full bg-[#101828] hover:bg-slate-800 disabled:opacity-60 disabled:cursor-not-allowed active:scale-98 text-white font-bold text-sm sm:text-base py-3.5 rounded-2xl shadow-xs transition flex items-center justify-center gap-2.5 cursor-pointer mt-2"
                  >
                    <CheckCircle2 className="w-5 h-5 text-white stroke-[2.2]" />
                    <span>
                      {returningEmpty
                        ? 'Confirming Receipt...'
                        : 'Confirm Empty Receipt into Depot'}
                    </span>
                  </button>
                </form>
              </div>

              {/* Bottom footer */}
              <div>
                <div className="border-b border-slate-200/80 my-4" />
                <div className="flex items-center justify-between text-xs sm:text-[13px] pt-0.5">
                  <span className="text-slate-500 font-medium">Updates depot balance atomically</span>
                  <span className="text-[#047857] font-bold">Ledger: Real-time</span>
                </div>
              </div>
            </div>
          </div>

          {/* Stock Movement History (Audit Ledger) Table Card */}
          <div
            id="audit-ledger-section"
            className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden"
          >
            <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Stock Movement History (Audit Ledger)
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Chronological, immutable audit ledger for every cylinder dispatch, receipt, and transfer
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportCSV}
                className="text-xs font-bold px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 transition cursor-pointer self-start md:self-auto"
              >
                Download Settlement Ledger
              </button>
            </div>

            {/* Filter Chips & Search toolbar */}
            <div className="p-4 px-6 bg-slate-50/50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAuditFilter('All');
                    setLedgerPage(1);
                  }}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    auditFilter === 'All'
                      ? 'bg-[#BC0118] text-white shadow-2xs'
                      : 'bg-white border border-slate-200/90 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Movements ({ledgerCounts.All})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuditFilter('Issues');
                    setLedgerPage(1);
                  }}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    auditFilter === 'Issues'
                      ? 'bg-[#BC0118] text-white shadow-2xs'
                      : 'bg-white border border-slate-200/90 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Issues to Partners ({ledgerCounts.Issues})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuditFilter('Returns');
                    setLedgerPage(1);
                  }}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    auditFilter === 'Returns'
                      ? 'bg-[#BC0118] text-white shadow-2xs'
                      : 'bg-white border border-slate-200/90 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Returns by Partners ({ledgerCounts.Returns})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuditFilter('Plant');
                    setLedgerPage(1);
                  }}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    auditFilter === 'Plant'
                      ? 'bg-[#BC0118] text-white shadow-2xs'
                      : 'bg-white border border-slate-200/90 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Dispatches to Plant ({ledgerCounts.Plant})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuditFilter('Refills');
                    setLedgerPage(1);
                  }}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    auditFilter === 'Refills'
                      ? 'bg-[#BC0118] text-white shadow-2xs'
                      : 'bg-white border border-slate-200/90 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Primary Refills ({ledgerCounts.Refills})
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500 bg-white border border-slate-200/90 px-3 py-1.5 rounded-xl shadow-2xs">
                  {new Date().toLocaleDateString('en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                <select
                  value={ledgerPartnerId}
                  onChange={(e) => {
                    setLedgerPartnerId(e.target.value);
                    setLedgerPage(1);
                  }}
                  aria-label="Filter ledger by delivery partner"
                  className="text-xs font-bold text-slate-700 bg-white border border-slate-200/90 px-3 py-1.5 rounded-xl shadow-2xs focus:outline-none cursor-pointer"
                >
                  <option value="">All partners</option>
                  {movements.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[1000px]">
                <thead>
                  <tr className="border-b border-slate-200/80 text-[10px] font-bold uppercase text-slate-400 tracking-wider bg-slate-50/50">
                    <th className="py-3.5 pl-6 min-w-[150px]">Movement Ref #</th>
                    <th className="py-3.5 min-w-[140px]">Date &amp; Time</th>
                    <th className="py-3.5 min-w-[150px]">Movement Type</th>
                    <th className="py-3.5 min-w-[100px]">Condition</th>
                    <th className="py-3.5 min-w-[100px]">Quantity</th>
                    <th className="py-3.5 min-w-[170px]">Source</th>
                    <th className="py-3.5 min-w-[180px]">Destination</th>
                    <th className="py-3.5 min-w-[140px]">Recorded By</th>
                    <th className="py-3.5 pr-6 min-w-[110px] text-right">Status / Sign</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAudit.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-4 pl-6 font-extrabold text-slate-900">{a.ref}</td>
                      <td className="py-4 text-slate-500 font-medium">{a.dateTime}</td>
                      <td className="py-4 font-bold text-slate-800">{a.type}</td>
                      <td className="py-4">
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded ${
                            a.condition === 'FILLED' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {a.condition}
                        </span>
                      </td>
                      <td className="py-4 font-black">
                        <span className={a.quantity.includes('+') ? 'text-emerald-600' : 'text-red-600'}>
                          {a.quantity}
                        </span>
                      </td>
                      <td className="py-4 text-slate-700 font-medium">{a.source}</td>
                      <td className="py-4 text-slate-700 font-medium">{a.destination}</td>
                      <td className="py-4 text-slate-500 font-medium">{a.recordedBy}</td>
                      <td className="py-4 pr-6 text-right">
                        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          {a.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-4 px-6 bg-slate-50/50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>
                Displaying {auditRecords.length} of {ledgerTotalCount} stock movements
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={ledgerPage <= 1}
                  onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 text-slate-500 hover:text-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-900 font-bold">
                  Page {ledgerPage} of {ledgerTotalPages}
                </span>
                <button
                  type="button"
                  disabled={ledgerPage >= ledgerTotalPages}
                  onClick={() => setLedgerPage((p) => Math.min(ledgerTotalPages, p + 1))}
                  className="px-2.5 py-1 text-slate-700 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Card: Daily Physical Count Reconciliation */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Daily Physical Count Reconciliation
              </h3>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Three-point validation confirming physical on-premises inventory matches computed stock ledger and live custody balances.
              </p>
            </div>

            {(() => {
              const selectedAuditProduct =
                depotProducts.find((dp) => dp.productId === auditProductId) || depotProducts[0];
              const computedTotal = selectedAuditProduct
                ? selectedAuditProduct.filled
                : inventoryStats.totalFilled;
              const physicalCount =
                physicalAuditInput.trim() === ''
                  ? computedTotal
                  : Math.max(0, parseInt(physicalAuditInput, 10) || 0);
              const variance = physicalCount - computedTotal;
              return (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block tracking-wider">
                      System Computed Log
                    </span>
                    <span className="text-2xl font-black text-slate-900 block">
                      {computedTotal} Filled Units
                    </span>
                    <span className="text-xs text-slate-500 font-medium block">
                      {selectedAuditProduct
                        ? `${selectedAuditProduct.label} · ${selectedAuditProduct.empty} empty in depot`
                        : `Plus ${inventoryStats.totalEmpty} empty & ${inventoryStats.totalPartnerTransit} in transit`}
                    </span>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                        Physical Audit Count
                      </span>
                      {depotProducts.length > 0 && (
                        <select
                          aria-label="Audit Product"
                          value={selectedAuditProduct?.productId || ''}
                          onChange={(e) => {
                            setAuditProductId(e.target.value);
                            setPhysicalAuditInput('');
                          }}
                          className="bg-white border border-slate-200 rounded-md px-2 py-0.5 text-[10px] font-bold text-slate-700 cursor-pointer focus:outline-none"
                        >
                          {depotProducts.map((dp) => (
                            <option key={dp.productId} value={dp.productId}>
                              {dp.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="flex items-baseline gap-2">
                      <input
                        type="number"
                        min="0"
                        value={physicalAuditInput === '' ? String(computedTotal) : physicalAuditInput}
                        onChange={(e) => setPhysicalAuditInput(e.target.value)}
                        aria-label="Physical Audit Count"
                        className="w-28 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xl font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                      />
                      <span className="text-sm font-bold text-slate-600">Cylinders Counted</span>
                    </div>
                    <span className="text-xs text-slate-500 font-medium block">
                      Verified by {currentUser.name}
                    </span>
                  </div>

                  <div
                    className={`p-4 rounded-xl border space-y-1 ${
                      variance === 0
                        ? 'bg-emerald-50 border-emerald-200/80'
                        : 'bg-amber-50 border-amber-200/80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          variance === 0 ? 'text-emerald-800' : 'text-amber-800'
                        }`}
                      >
                        Tally Variance
                      </span>
                      {variance === 0 ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 stroke-[2.5]" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 stroke-[2.5]" />
                      )}
                    </div>
                    <span
                      className={`text-2xl font-black block ${
                        variance === 0 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {variance === 0
                        ? '0 units (Zero variance)'
                        : `${variance > 0 ? `+${variance}` : variance} units variance`}
                    </span>
                    <span
                      className={`text-xs font-medium block ${
                        variance === 0 ? 'text-emerald-800' : 'text-amber-800'
                      }`}
                    >
                      {variance === 0
                        ? 'Zero discrepancy. Stock reconciled to warehouse floor.'
                        : 'Physical count differs from computed depot balance.'}
                    </span>
                    {variance !== 0 && can('inventory.movements') && (auditProductId || depotProducts[0]?.productId) && (
                      <button
                        type="button"
                        disabled={isSavingAudit}
                        onClick={async () => {
                          if (activeDepotCode === 'ALL') {
                            triggerToast('Select a specific branch depot (top right) to reconcile physical audit.');
                            return;
                          }
                          const targetProductId = auditProductId || depotProducts[0]?.productId;
                          if (!targetProductId) return;
                          setIsSavingAudit(true);
                          try {
                            if (activeDepotCode === 'ALL') {
        triggerToast('Select a specific branch depot (top right) to record depot stock movements.');
        return;
      }

      const res = await fetch('/api/inventory/depot', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                depotCode: activeDepotCode,
                                movementType: 'STOCK_ADJUSTMENT',
                                notes: `Physical Audit Count reconciliation (${variance > 0 ? `+${variance}` : variance} units)`,
                                items: [
                                  {
                                    productId: targetProductId,
                                    state: 'FILLED',
                                    quantity: variance,
                                  },
                                ],
                              }),
                            });
                            const data = await res.json().catch(() => ({}));
                            if (!res.ok || !data.success) {
                              triggerToast(data?.error?.message || 'Failed to save audit adjustment.');
                              return;
                            }
                            setPhysicalAuditInput('');
                            triggerToast('Physical audit variance reconciled in database.');
                            await refreshInventoryData();
                          } catch (err) {
                            triggerToast(err instanceof Error ? err.message : 'Error saving audit.');
                          } finally {
                            setIsSavingAudit(false);
                          }
                        }}
                        className="mt-2 w-full bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold text-xs py-1.5 px-3 rounded-lg transition cursor-pointer"
                      >
                        {isSavingAudit ? 'Reconciling...' : 'Reconcile Variance to Ledger'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </main>
      </div>

      {/* Modal 1: Request Stock Refill */}
      {showRefillModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] max-w-lg w-full shadow-2xl border border-slate-100 p-7 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-900">Request Primary Stock Refill</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Place replenishment indentation with bottling plant
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRefillModal(false)}
                className="text-slate-700 hover:text-slate-900 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (submittingRefill) return;
                const qtyNum = parseInt(refillQty, 10) || 0;
                if (qtyNum <= 0) {
                  triggerToast('Please specify a valid refill quantity.');
                  return;
                }
                if (activeDepotCode === 'ALL') {
                  triggerToast('Select a specific branch depot (top right) to record stock refills.');
                  return;
                }
                const targetProduct =
                  depotProducts.find((p) => p.productId === refillProductId) || depotProducts[0];
                if (!targetProduct) {
                  triggerToast('No cylinder product available.');
                  return;
                }
                setSubmittingRefill(true);
                try {
                  if (activeDepotCode === 'ALL') {
        triggerToast('Select a specific branch depot (top right) to record depot stock movements.');
        return;
      }

      const res = await fetch('/api/inventory/depot', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      depotCode: activeDepotCode,
                      movementType: 'DEPOT_REFILL',
                      notes: `Primary Refill from ${refillPlantSource}`,
                      items: [
                        {
                          productId: targetProduct.productId,
                          state: 'FILLED',
                          quantity: qtyNum,
                        },
                      ],
                    }),
                  });
                  const data = await res.json();
                  if (!res.ok || !data.success) {
                    triggerToast(
                      data?.error?.message || data?.message || 'Failed to record stock refill.'
                    );
                    return;
                  }
                  await refreshInventoryData();
                  triggerToast(
                    `Stock refill recorded: +${qtyNum} ${targetProduct.label} from ${refillPlantSource}.`
                  );
                  setShowRefillModal(false);
                } catch (err) {
                  console.error('Error submitting stock refill:', err);
                  triggerToast('Network error while recording stock refill.');
                } finally {
                  setSubmittingRefill(false);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Cylinder Type</label>
                <select
                  value={refillProductId}
                  onChange={(e) => setRefillProductId(e.target.value)}
                  className="w-full bg-[#F1F4FA] rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 focus:outline-none"
                >
                  {depotProducts.length === 0 ? (
                    <option value="">Loading cylinder types...</option>
                  ) : (
                    depotProducts.map((prod) => (
                      <option key={prod.productId} value={prod.productId}>
                        {prod.label} ({prod.filled} in depot)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Required Quantity</label>
                <input
                  type="number"
                  min="1"
                  value={refillQty}
                  onChange={(e) => setRefillQty(e.target.value)}
                  className="w-full bg-[#F1F4FA] rounded-xl px-4 py-2.5 text-xs font-bold text-slate-800 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Plant Indent Source</label>
                <select
                  value={refillPlantSource}
                  onChange={(e) => setRefillPlantSource(e.target.value)}
                  className="w-full bg-[#F1F4FA] rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 focus:outline-none"
                >
                  <option value="Indian Oil Bottling Plant - Madurai Division">
                    Indian Oil Bottling Plant - Madurai Division
                  </option>
                  <option value="Regional Buffer Storage - Tuticorin">
                    Regional Buffer Storage - Tuticorin
                  </option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowRefillModal(false)}
                  className="bg-[#EEF2F8] text-slate-700 font-bold text-xs px-5 py-2.5 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRefill}
                  className="bg-[#BC0118] disabled:opacity-60 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-xs cursor-pointer"
                >
                  {submittingRefill ? 'Recording Refill...' : 'Confirm Refill Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Record Stock Movement (matching exact attached design - full flow) */}
      {showStockMovementModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] max-w-xl w-full shadow-2xl border border-slate-100 p-7 sm:p-8 space-y-6 animate-in fade-in zoom-in-95 duration-150 max-h-[92vh] overflow-y-auto">
            {/* Header: Title, Subtitle, Close X */}
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  Record Stock Movement
                </h3>
                <p className="text-xs sm:text-[13px] text-slate-500 font-medium mt-1">
                  Link customer for exclusive cylinder dispatch handovers
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStockMovementModal(false)}
                className="text-slate-900 hover:text-slate-600 p-1 cursor-pointer transition"
                title="Close"
              >
                <X className="w-6 h-6 stroke-[1.8]" />
              </button>
            </div>

            <form onSubmit={handleCommitMovementEntry} className="space-y-4">
              {/* Field 1: TRANSACTION CATEGORY */}
              <div>
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                  Transaction Category
                </label>
                <div className="relative">
                  <select
                    value={movementCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setMovementCategory(nextCat);
                      if (nextCat === 'Dispatch Empty Cylinders to Plant') {
                        setCylinderItems((prev) =>
                          prev.map((ci) => ({ ...ci, state: 'Empty (Awaiting Refill)' }))
                        );
                      }
                    }}
                    className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-10 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                  >
                    <option value="Receive Filled Cylinders">Receive Filled Cylinders</option>
                    <option value="Issue to Delivery Partner">Issue to Delivery Partner</option>
                    <option value="Receive Empty Cylinders">Receive Empty Cylinders</option>
                    <option value="Dispatch Empty Cylinders to Plant">Dispatch Empty Cylinders to Plant</option>
                    <option value="Stock Adjustment">Stock Adjustment</option>
                  </select>
                  <ChevronDown className="w-5 h-5 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                </div>
              </div>

              {(movementCategory === 'Issue to Delivery Partner' ||
                movementCategory === 'Receive Empty Cylinders') && (
                <div>
                  <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                    Delivery Partner
                  </label>
                  <div className="relative">
                    <select
                      value={movementPartnerId}
                      onChange={(e) => setMovementPartnerId(e.target.value)}
                      className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-10 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                    >
                      {movements.length === 0 ? (
                        <option value="">
                          {isLoadingPartners ? 'Loading partners...' : 'No partners available'}
                        </option>
                      ) : (
                        movements.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.code}) · {m.route}
                          </option>
                        ))
                      )}
                    </select>
                    <ChevronDown className="w-5 h-5 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                  </div>
                </div>
              )}

              {/* Dynamic Cylinder Category Rows (Full Flow) */}
              <div className="space-y-4">
                {cylinderItems.map((item) => (
                  <div key={item.id} className="space-y-4">
                    {/* Row 1: CYLINDER SIZE & CYLINDER STATE */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                          Cylinder Size
                        </label>
                        <div className="relative">
                          <select
                            value={item.size}
                            onChange={(e) => handleUpdateCylinderItem(item.id, 'size', e.target.value)}
                            className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-10 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                          >
                            {depotProducts.length === 0 ? (
                              <option value="">Loading cylinder types...</option>
                            ) : (
                              depotProducts.map((prod) => (
                                <option key={prod.productId} value={prod.productId}>
                                  {prod.label}
                                </option>
                              ))
                            )}
                          </select>
                          <ChevronDown className="w-5 h-5 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                            Cylinder State
                          </label>
                          {cylinderItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveCylinderItem(item.id)}
                              className="text-[11px] font-semibold text-slate-400 hover:text-red-600 transition cursor-pointer"
                              title="Remove category"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <select
                            value={item.state}
                            onChange={(e) => handleUpdateCylinderItem(item.id, 'state', e.target.value)}
                            className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-10 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                          >
                            <option value="Filled (Sealed & Checked)">Filled (Sealed &amp; Checked)</option>
                            <option value="Empty (Awaiting Refill)">Empty (Awaiting Refill)</option>
                            <option value="Damaged / Defective">Damaged / Defective</option>
                          </select>
                          <ChevronDown className="w-5 h-5 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                        </div>
                      </div>
                    </div>

                    {/* Row 2: MOVEMENT QUANTITY & PRICE */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                          Movement Quantity
                        </label>
                        <input
                          type="number"
                          min={movementCategory === 'Stock Adjustment' ? undefined : 1}
                          value={item.quantity}
                          onChange={(e) => handleUpdateCylinderItem(item.id, 'quantity', e.target.value)}
                          className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                          placeholder="20"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                          Price
                        </label>
                        <div className="relative">
                          <span className="absolute left-5 top-1/2 -translate-y-1/2 font-bold text-slate-900 text-sm sm:text-base">
                            ₹
                          </span>
                          <input
                            type="text"
                            value={item.price}
                            onChange={(e) => handleUpdateCylinderItem(item.id, 'price', e.target.value)}
                            className="w-full bg-[#F1F4FA] rounded-2xl pl-10 pr-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                            placeholder=""
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add Cylinder Category Button */}
              <button
                type="button"
                onClick={handleAddCylinderCategory}
                className="w-full bg-[#F1F4FA] hover:bg-slate-200 active:scale-98 text-slate-900 font-bold text-sm sm:text-base py-3.5 rounded-2xl flex items-center justify-center gap-2.5 transition cursor-pointer my-2"
              >
                <PlusCircle className="w-5 h-5 text-slate-900 stroke-[2]" />
                <span>Add Cylinder Category</span>
              </button>

              {/* Field: REFERENCE / TRUCK BILL OF LADING # */}
              <div>
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                  Reference / Truck Bill of Lading #
                </label>
                <input
                  type="text"
                  value={truckBillNumber}
                  onChange={(e) => setTruckBillNumber(e.target.value)}
                  placeholder="eg. TNO:09876"
                  className="w-full bg-[#F1F4FA] border border-blue-400/90 rounded-2xl px-5 py-3.5 text-sm sm:text-base font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              {/* Footer Actions: Cancel & Commit Movement Entry */}
              <div className="flex items-center justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowStockMovementModal(false)}
                  className="bg-[#EEF2F8] hover:bg-slate-200 active:scale-98 text-slate-800 font-bold text-sm px-7 py-3 rounded-2xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={committingMovement}
                  className="bg-[#BC0118] hover:bg-red-800 disabled:opacity-60 active:scale-98 text-white font-bold text-sm px-7 py-3 rounded-2xl shadow-xs transition cursor-pointer"
                >
                  {committingMovement ? 'Saving Movement...' : 'Commit Movement Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Record Cylinder Issue (matching exact attached design - full flow) */}
      {showRecordCylinderIssueModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] max-w-xl w-full shadow-2xl border border-slate-100 p-7 sm:p-8 space-y-5 animate-in fade-in zoom-in-95 duration-150 max-h-[92vh] overflow-y-auto">
            {/* Header: Title, Subtitle, Close X, Divider */}
            <div>
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                    Record Cylinder Issue
                  </h3>
                  <p className="text-xs sm:text-[13px] text-slate-500 font-medium mt-1">
                    Gate pass issuance for filled cylinders
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRecordCylinderIssueModal(false)}
                  className="text-slate-900 hover:text-slate-600 p-1 cursor-pointer transition"
                  title="Close"
                >
                  <X className="w-6 h-6 stroke-[1.8]" />
                </button>
              </div>
              <div className="border-b border-slate-200/80 mt-4" />
            </div>

            <form onSubmit={handleCommitCylinderIssue} className="space-y-4">
              {/* Field 1: SELECTED DELIVERY PARTNER */}
              <div>
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                  Selected Delivery Partner
                </label>
                <div className="relative">
                  <select
                    value={modalSelectedPartner}
                    onChange={(e) => setModalSelectedPartner(e.target.value)}
                    className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-10 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                  >
                    {movements.length === 0 ? (
                      <option value="">
                        {isLoadingPartners ? 'Loading partners...' : 'No partners available'}
                      </option>
                    ) : (
                      movements.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.code})
                        </option>
                      ))
                    )}
                  </select>
                  <ChevronDown className="w-5 h-5 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                </div>
              </div>

              {/* Field 2: AVAILABLE AGENCY STOCK */}
              <div>
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                  Available Agency Stock
                </label>
                <div className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 flex items-center justify-between">
                  <span className="text-sm sm:text-base font-bold text-slate-900">
                    {inventoryStats.totalFilled} Filled Cylinders
                  </span>
                  <div className="text-right">
                    <span className="text-[10px] font-medium text-slate-500 block">
                      Partner Limit Status
                    </span>
                    {(() => {
                      const sel = movements.find((m) => m.id === modalSelectedPartner);
                      const held = (sel?.currentFilled ?? 0) + (sel?.currentEmpty ?? 0);
                      return (
                        <span
                          className={`text-xs font-bold block ${
                            held >= maxVanCapacity ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {held >= maxVanCapacity
                            ? `Near/Over Cap (${held}/${maxVanCapacity})`
                            : `Safe (${held}/${maxVanCapacity} cap)`}
                        </span>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Dynamic Cylinder Issue Rows */}
              <div className="space-y-4">
                {issueCylinderItems.map((item) => (
                  <div key={item.id} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                        Cylinder Size
                      </label>
                      <div className="relative">
                        <select
                          value={item.size}
                          onChange={(e) =>
                            handleUpdateIssueCylinderItem(item.id, 'size', e.target.value)
                          }
                          className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-10 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                        >
                          {depotProducts.length > 0 ? (
                            depotProducts.map((prod) => (
                              <option key={prod.productId} value={prod.productId}>
                                {prod.label} ({prod.filled} ready)
                              </option>
                            ))
                          ) : (
                            <>
                              <option value="14.2 Kg Domestic">14.2 Kg Domestic</option>
                              <option value="19.2 Kg Commercial">19.2 Kg Commercial</option>
                              <option value="19.5 Kg Commercial">19.5 Kg Commercial</option>
                              <option value="47.5 Kg Industrial">47.5 Kg Industrial</option>
                              <option value="5 Kg Domestic">5 Kg Domestic</option>
                            </>
                          )}
                        </select>
                        <ChevronDown className="w-5 h-5 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                          Filled Issue Quantity
                        </label>
                        {issueCylinderItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveIssueCylinderItem(item.id)}
                            className="text-[11px] font-semibold text-slate-400 hover:text-red-600 transition cursor-pointer"
                            title="Remove size"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) =>
                          handleUpdateIssueCylinderItem(item.id, 'quantity', e.target.value)
                        }
                        className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                        placeholder="10"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Add Cylinder Size Button */}
              <button
                type="button"
                onClick={handleAddIssueCylinderSize}
                className="w-full bg-[#F1F4FA] hover:bg-slate-200 active:scale-98 text-slate-900 font-bold text-sm sm:text-base py-3.5 rounded-2xl flex items-center justify-center gap-2.5 transition cursor-pointer my-2"
              >
                <PlusCircle className="w-5 h-5 text-slate-900 stroke-[2]" />
                <span>Add Cylinder Size</span>
              </button>

              {/* Field: GATE PASS DISSPATCH NOTES */}
              <div>
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                  Gate Pass Disspatch Notes
                </label>
                <input
                  type="text"
                  value={gatePassNotes}
                  onChange={(e) => setGatePassNotes(e.target.value)}
                  placeholder="eg. Morning second run:"
                  className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 text-sm sm:text-base font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>

              {/* Footer Actions: Cancel & Issue Cylinders & Print Pass */}
              <div className="flex items-center justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowRecordCylinderIssueModal(false)}
                  className="bg-[#EEF2F8] hover:bg-slate-200 active:scale-98 text-slate-800 font-bold text-sm px-7 py-3 rounded-2xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={issuingModal}
                  className="bg-[#BC0118] hover:bg-red-800 disabled:opacity-60 active:scale-98 text-white font-bold text-sm px-7 py-3 rounded-2xl shadow-xs transition cursor-pointer"
                >
                  {issuingModal ? 'Issuing Cylinders...' : 'Issue Cylinders & Print Pass'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Partner Details & Movement History */}
      {viewPartnerDetails && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] max-w-lg w-full shadow-2xl border border-slate-100 p-7 space-y-5 animate-in fade-in zoom-in-95 duration-150 text-xs">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">{viewPartnerDetails.name}</h3>
                <p className="text-slate-400 font-medium">
                  {viewPartnerDetails.code} · {viewPartnerDetails.route} Route
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewPartnerDetails(null)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="bg-red-50/60 p-3 rounded-xl border border-red-100">
                <span className="text-[10px] font-bold uppercase text-red-500 block">Filled In Custody</span>
                <span className="text-xl font-black text-red-700 block mt-0.5">
                  {viewPartnerDetails.currentFilled} units
                </span>
              </div>
              <div className="bg-blue-50/60 p-3 rounded-xl border border-blue-100">
                <span className="text-[10px] font-bold uppercase text-blue-500 block">Empty In Custody</span>
                <span className="text-xl font-black text-blue-700 block mt-0.5">
                  {viewPartnerDetails.currentEmpty} units
                </span>
              </div>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl space-y-2 border border-slate-100">
              <div className="flex justify-between">
                <span className="text-slate-500">Filled Cylinders Issued:</span>
                <span className="font-bold text-slate-900">{viewPartnerDetails.filledIssued} units</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Empty Cylinders Collected:</span>
                <span className="font-bold text-slate-900">{viewPartnerDetails.emptyCollected} units</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Empty Cylinders Deposited to Depot:</span>
                <span className="font-bold text-slate-900">{viewPartnerDetails.emptyDeposited} units</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Last Dispatch Time:</span>
                <span className="font-bold text-slate-900">{viewPartnerDetails.lastDispatch}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setViewPartnerDetails(null)}
                className="bg-slate-900 text-white font-bold px-5 py-2 rounded-xl cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Action Feedback Toast */}
      {actionToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
          <Check className="w-4 h-4 text-emerald-400 stroke-[2.5]" />
          <span>{actionToast}</span>
        </div>
      )}
    </div>
  );
}
