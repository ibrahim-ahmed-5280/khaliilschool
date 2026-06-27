import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Brand = {
  id: string;
  name: string;
  logo: string;
  logoUrl?: string | null;
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  text: string;
};

export type TenantBrandDto = {
  displayName?: string | null;
  logoUrl?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  accentColor?: string | null;
  backgroundColor?: string | null;
  textColor?: string | null;
};

export const schoolAccessBrand: Brand = {
  id: 'school-access',
  name: 'Khaliil School',
  logo: 'KS',
  logoUrl: null,
  primary: '#1d2b53',
  secondary: '#7ab8ff',
  accent: '#7ab8ff',
  background: '#f5f7fb',
  text: '#101828',
};

export const platformBrand: Brand = {
  id: 'platform',
  name: 'Khaliil Platform',
  logo: 'KP',
  logoUrl: null,
  primary: '#1d2b53',
  secondary: '#7ab8ff',
  accent: '#7ab8ff',
  background: '#f5f7fb',
  text: '#101828',
};

const fallbackBrand = schoolAccessBrand;

type BrandContextValue = {
  brand: Brand;
  setBrand: (brand: Brand) => void;
};

const BrandContext = createContext<BrandContextValue | null>(null);

function applyBrand(brand: Brand) {
  const root = document.documentElement;
  root.style.setProperty('--brand-primary', brand.primary);
  root.style.setProperty('--brand-secondary', brand.secondary);
  root.style.setProperty('--brand-accent', brand.accent);
  root.style.setProperty('--brand-background', brand.background);
  root.style.setProperty('--brand-text', brand.text);
  document.title = brand.name;
}

export function BrandProvider({ children }: { children: ReactNode }) {
  const [brand, setBrand] = useState<Brand>(fallbackBrand);

  useEffect(() => {
    applyBrand(brand);
  }, [brand]);

  const value = useMemo(() => ({ brand, setBrand }), [brand]);

  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
}

export function useBrand() {
  const context = useContext(BrandContext);
  if (!context) {
    throw new Error('useBrand must be used within BrandProvider');
  }
  return context;
}

export function buildBrandFromTenant(input: TenantBrandDto | null | undefined, fallbackName?: string): Brand {
  const name = input?.displayName ?? fallbackName ?? fallbackBrand.name;
  const initials = name
    .split(' ')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return {
    id: 'tenant-brand',
    name,
    logo: initials || fallbackBrand.logo,
    logoUrl: input?.logoUrl ?? null,
    primary: input?.primaryColor ?? fallbackBrand.primary,
    secondary: input?.secondaryColor ?? fallbackBrand.secondary,
    accent: input?.accentColor ?? fallbackBrand.accent,
    background: input?.backgroundColor ?? fallbackBrand.background,
    text: input?.textColor ?? fallbackBrand.text,
  };
}
