import { prisma } from '@/lib/prisma';

export interface AgencyProfileSettings {
  name: string;
  brandName: string;
  gstin: string;
  pan: string;
  cin: string;
  headOfficeAddress: string;
  contactPhone: string;
  dispatchHotline: string;
  accountsEmail: string;
  supportEmail: string;
}

export interface CommercialPricingSettings {
  cylinder19kgCommercial: number;
  cylinder25kgCommercial?: number;
  cylinder47kgIndustrial: number;
  cylinder14kgDomestic: number;
  cylinder5kgMiniCommercial: number;
  commercialGstPercent: number;
  domesticGstPercent: number;
  cylinderDeposit19kg: number;
  cylinderDeposit47kg: number;
  cylinderDeposit14kg: number;
  defaultCreditDays: number;
  defaultCreditLimit: number;
}

export interface FleetControlSettings {
  maxVanCapacity: number;
  dailyCashHandoverCutoffTime: string;
  mandatorySignaturePod: boolean;
  emptyCylinderAuditRequired: boolean;
  autoRescheduleFailedDrops: boolean;
  expenseAutoApprovalLimit: number;
}

export interface AgencySettingsPayload {
  agency: AgencyProfileSettings;
  commercialPricing: CommercialPricingSettings;
  fleetControls: FleetControlSettings;
  systemInfo: {
    appVersion: string;
    framework: string;
    databaseProvider: string;
    environment: string;
    lastSyncTimestamp: string;
  };
}

export const DEFAULT_AGENCY_SETTINGS: Omit<AgencySettingsPayload, 'systemInfo'> = {
  agency: {
    name: 'Super Gas Logistics Private Limited',
    brandName: 'Super Gas Direct Dispatch',
    gstin: '33AAACH1234F1Z8',
    pan: 'AAACH1234F',
    cin: 'U40200TN2022PTC148921',
    headOfficeAddress: 'Plot 18/A, Logistics Corridor, Ring Road Bypass, Madurai - 625020, Tamil Nadu',
    contactPhone: '+91 452 2345678',
    dispatchHotline: '+91 98421 54321',
    accountsEmail: 'accounts@supergas.in',
    supportEmail: 'care@supergas.in',
  },
  commercialPricing: {
    cylinder19kgCommercial: 1850.0,
    cylinder25kgCommercial: 2450.0,
    cylinder47kgIndustrial: 4200.0,
    cylinder14kgDomestic: 850.0,
    cylinder5kgMiniCommercial: 620.0,
    commercialGstPercent: 18,
    domesticGstPercent: 5,
    cylinderDeposit19kg: 2500.0,
    cylinderDeposit47kg: 6000.0,
    cylinderDeposit14kg: 1500.0,
    defaultCreditDays: 15,
    defaultCreditLimit: 25000.0,
  },
  fleetControls: {
    maxVanCapacity: 30,
    dailyCashHandoverCutoffTime: '19:30',
    mandatorySignaturePod: true,
    emptyCylinderAuditRequired: true,
    autoRescheduleFailedDrops: true,
    expenseAutoApprovalLimit: 500.0,
  },
};

function buildSystemInfo(lastSyncTimestamp: string) {
  return {
    appVersion: 'v2.4.0-production',
    framework: 'Next.js 16 (App Router) + Prisma ORM',
    databaseProvider: 'PostgreSQL Serverless (AWS Neon)',
    environment: process.env.NODE_ENV || 'production',
    lastSyncTimestamp,
  };
}

export async function getAgencySettings(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dbClient: any = prisma
): Promise<AgencySettingsPayload> {
  try {
    const record = await dbClient.agencyConfig.findUnique({
      where: { id: 'default' },
    });

    if (record) {
      return {
        agency: { ...DEFAULT_AGENCY_SETTINGS.agency, ...(record.agency as Partial<AgencyProfileSettings>) },
        commercialPricing: {
          ...DEFAULT_AGENCY_SETTINGS.commercialPricing,
          ...(record.commercialPricing as Partial<CommercialPricingSettings>),
        },
        fleetControls: {
          ...DEFAULT_AGENCY_SETTINGS.fleetControls,
          ...(record.fleetControls as Partial<FleetControlSettings>),
        },
        systemInfo: buildSystemInfo(record.updatedAt.toISOString()),
      };
    }
  } catch (err) {
    console.warn('Could not read AgencyConfig from DB, using defaults:', err);
  }

  return {
    ...DEFAULT_AGENCY_SETTINGS,
    systemInfo: buildSystemInfo(new Date().toISOString()),
  };
}

export async function saveAgencySettings(input: {
  agency?: Partial<AgencyProfileSettings>;
  commercialPricing?: Partial<CommercialPricingSettings>;
  fleetControls?: Partial<FleetControlSettings>;
}): Promise<AgencySettingsPayload> {
  const current = await getAgencySettings();

  const nextAgency = { ...current.agency, ...(input.agency || {}) };
  const nextPricing = { ...current.commercialPricing, ...(input.commercialPricing || {}) };
  const nextFleet = { ...current.fleetControls, ...(input.fleetControls || {}) };

  const saved = await prisma.$transaction(
    async (tx) => {
      const upserted = await tx.agencyConfig.upsert({
        where: { id: 'default' },
        update: {
          agency: nextAgency,
          commercialPricing: nextPricing,
          fleetControls: nextFleet,
        },
        create: {
          id: 'default',
          agency: nextAgency,
          commercialPricing: nextPricing,
          fleetControls: nextFleet,
        },
      });

      if (input.commercialPricing) {
        const priceSyncs: Array<{ codes: string[]; unitPrice: number }> = [
          {
            codes: ['19KG_COMM', 'COMM_19KG', '19.5KG_COMM'],
            unitPrice: Number(nextPricing.cylinder19kgCommercial),
          },
          {
            codes: ['25KG_COMM', 'COMM_25KG'],
            unitPrice: Number(nextPricing.cylinder25kgCommercial ?? 2450.0),
          },
          {
            codes: ['47.5KG_IND', '47KG_IND', 'IND_47KG'],
            unitPrice: Number(nextPricing.cylinder47kgIndustrial),
          },
          {
            codes: ['14.2KG_DOM', '14KG_DOM', 'DOM_14KG'],
            unitPrice: Number(nextPricing.cylinder14kgDomestic),
          },
          {
            codes: ['5KG_DOM', '5KG_COMM', 'DOM_5KG', 'COMM_5KG'],
            unitPrice: Number(nextPricing.cylinder5kgMiniCommercial),
          },
        ];

        for (const sync of priceSyncs) {
          if (Number.isFinite(sync.unitPrice) && sync.unitPrice > 0) {
            await tx.cylinderProduct.updateMany({
              where: { code: { in: sync.codes } },
              data: { unitPrice: sync.unitPrice },
            });
          }
        }
      }

      return upserted;
    },
    { timeout: 20000, maxWait: 10000 }
  );

  return {
    agency: nextAgency,
    commercialPricing: nextPricing,
    fleetControls: nextFleet,
    systemInfo: buildSystemInfo(saved.updatedAt.toISOString()),
  };
}

export function getGstPercentForCustomerType(
  customerType: string | null | undefined,
  pricing: CommercialPricingSettings
): number {
  return customerType?.toUpperCase() === 'DOMESTIC'
    ? pricing.domesticGstPercent
    : pricing.commercialGstPercent;
}

export function getDefaultCylinderPrice(
  cylinderType: string,
  pricing: CommercialPricingSettings
): number {
  const lower = cylinderType.toLowerCase();
  if (lower.includes('47')) return pricing.cylinder47kgIndustrial;
  if (lower.includes('14')) return pricing.cylinder14kgDomestic;
  if (lower.includes('5kg') || lower.includes('5 kg') || lower.includes('mini')) {
    return pricing.cylinder5kgMiniCommercial;
  }
  return pricing.cylinder19kgCommercial;
}
