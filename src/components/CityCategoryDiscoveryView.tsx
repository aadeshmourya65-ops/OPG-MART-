import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  BadgeCheck,
  Building2,
  ChevronRight,
  Hammer,
  HeartPulse,
  Leaf,
  Loader2,
  MapPin,
  Milk,
  Paintbrush,
  Search,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Store,
  UtensilsCrossed,
  Wrench,
  BookOpen,
  Footprints,
  Armchair,
  Apple,
  Cpu,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import catGroceryImg from '../assets/images/cat_grocery_tile_1797932309607.jpg';
import catFashionImg from '../assets/images/cat_fashion_tile_1797932309967.jpg';
import catMobilesImg from '../assets/images/cat_mobiles_tile_1797932311232.jpg';
import catElectronicsImg from '../assets/images/cat_electronics_tile_1797932311134.jpg';
import catHomeImg from '../assets/images/cat_home_furniture_tile_1797932311463.jpg';
import catBuildingImg from '../assets/images/cat_building_hardware_tile_1797932311828.jpg';
import { useLanguage, getLocalizedCategoryLabel } from '../i18n';
import { CustomerProfile, Distributor, MaterialItem, Shop } from '../types/opm';
import {
  getCategorySubcategories,
  SHOP_CATEGORIES,
  ShopCategoryDefinition,
} from '../utils/shopCategories';
import {
  buildCityCategoryDiscoveryResults,
  DiscoveryBusinessItem,
} from '../utils/cityCategoryDiscovery';
import {
  formatAuthenticLocationLabel,
  getRetailerShopImage,
} from '../utils/businessRoleGuards';
import { ShopFrontArtwork } from './Illustrations';

interface CityCategoryDiscoveryViewProps {
  shops: Shop[];
  distributors?: Distributor[];
  customerProfile: CustomerProfile;
  shopsLoading?: boolean;
  initialCategoryId?: string;
  cartCount?: number;
  onOpenCart?: () => void;
  onOpenRetailerShop: (shop: Shop) => void;
  onOpenNearby15Km: () => void;
  onSelectProduct?: (product: MaterialItem, shop: Shop) => void;
}

interface CategoryVisualMeta {
  shortEn: string;
  shortHi: string;
  image?: string;
  icon: LucideIcon;
  tintBg: string;
  iconColor: string;
}

const CATEGORY_VISUALS: Record<string, CategoryVisualMeta> = {
  kirana: {
    shortEn: 'Grocery',
    shortHi: 'किराना',
    image: catGroceryImg,
    icon: ShoppingBasket,
    tintBg: 'bg-emerald-50',
    iconColor: 'text-emerald-700',
  },
  clothing: {
    shortEn: 'Fashion',
    shortHi: 'फ़ैशन',
    image: catFashionImg,
    icon: Shirt,
    tintBg: 'bg-rose-50',
    iconColor: 'text-rose-700',
  },
  mobile: {
    shortEn: 'Mobiles',
    shortHi: 'मोबाइल',
    image: catMobilesImg,
    icon: Smartphone,
    tintBg: 'bg-sky-50',
    iconColor: 'text-sky-700',
  },
  electronics: {
    shortEn: 'Electronics',
    shortHi: 'इलेक्ट्रॉनिक',
    image: catElectronicsImg,
    icon: Cpu,
    tintBg: 'bg-indigo-50',
    iconColor: 'text-indigo-700',
  },
  furniture: {
    shortEn: 'Home',
    shortHi: 'होम',
    image: catHomeImg,
    icon: Armchair,
    tintBg: 'bg-teal-50',
    iconColor: 'text-teal-700',
  },
  building_material: {
    shortEn: 'Building',
    shortHi: 'निर्माण',
    image: catBuildingImg,
    icon: Building2,
    tintBg: 'bg-amber-50',
    iconColor: 'text-amber-700',
  },
  hardware: {
    shortEn: 'Hardware',
    shortHi: 'हार्डवेयर',
    icon: Wrench,
    tintBg: 'bg-slate-100',
    iconColor: 'text-slate-700',
  },
  paint: {
    shortEn: 'Paint',
    shortHi: 'पेंट',
    icon: Paintbrush,
    tintBg: 'bg-orange-50',
    iconColor: 'text-orange-700',
  },
  vegetable: {
    shortEn: 'Produce',
    shortHi: 'सब्ज़ियाँ',
    icon: Leaf,
    tintBg: 'bg-lime-50',
    iconColor: 'text-lime-700',
  },
  fruit: {
    shortEn: 'Fruits',
    shortHi: 'फल',
    icon: Apple,
    tintBg: 'bg-red-50',
    iconColor: 'text-red-700',
  },
  dairy: {
    shortEn: 'Dairy',
    shortHi: 'डेयरी',
    icon: Milk,
    tintBg: 'bg-blue-50',
    iconColor: 'text-blue-700',
  },
  restaurant: {
    shortEn: 'Food',
    shortHi: 'खाना',
    icon: UtensilsCrossed,
    tintBg: 'bg-amber-50',
    iconColor: 'text-amber-800',
  },
  footwear: {
    shortEn: 'Footwear',
    shortHi: 'जूते',
    icon: Footprints,
    tintBg: 'bg-zinc-100',
    iconColor: 'text-zinc-700',
  },
  medical: {
    shortEn: 'Medical',
    shortHi: 'मेडिकल',
    icon: HeartPulse,
    tintBg: 'bg-rose-50',
    iconColor: 'text-rose-700',
  },
  stationery: {
    shortEn: 'Books',
    shortHi: 'किताबें',
    icon: BookOpen,
    tintBg: 'bg-sky-50',
    iconColor: 'text-sky-700',
  },
  cosmetic: {
    shortEn: 'Beauty',
    shortHi: 'ब्यूटी',
    icon: Sparkles,
    tintBg: 'bg-pink-50',
    iconColor: 'text-pink-700',
  },
  other: {
    shortEn: 'More',
    shortHi: 'अन्य',
    icon: Hammer,
    tintBg: 'bg-slate-100',
    iconColor: 'text-slate-700',
  },
};

const RAIL_ORDER = [
  'kirana',
  'clothing',
  'mobile',
  'electronics',
  'furniture',
  'building_material',
  'hardware',
  'paint',
  'dairy',
  'vegetable',
  'fruit',
  'restaurant',
  'footwear',
  'medical',
  'cosmetic',
  'stationery',
  'other',
];

const getCategoryVisual = (id: string): CategoryVisualMeta =>
  CATEGORY_VISUALS[id] || {
    shortEn: 'Store',
    shortHi: 'स्टोर',
    icon: Store,
    tintBg: 'bg-slate-100',
    iconColor: 'text-slate-700',
  };

const CategoryTileGraphic: React.FC<{
  categoryId: string;
  alt: string;
  sizeClass?: string;
  iconClass?: string;
}> = ({ categoryId, alt, sizeClass = 'w-full h-full', iconClass = 'w-6 h-6' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const visual = getCategoryVisual(categoryId);
  const Icon = visual.icon;

  if (visual.image && !imgFailed) {
    return (
      <img
        src={visual.image}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} object-cover`}
      />
    );
  }

  return (
    <div className={`${sizeClass} ${visual.tintBg} flex items-center justify-center`}>
      <Icon className={`${iconClass} ${visual.iconColor}`} strokeWidth={1.9} />
    </div>
  );
};

export const CityCategoryDiscoveryView: React.FC<CityCategoryDiscoveryViewProps> = ({
  shops,
  customerProfile,
  shopsLoading = false,
  initialCategoryId,
  cartCount = 0,
  onOpenCart,
  onOpenRetailerShop,
  onOpenNearby15Km,
  onSelectProduct,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const savedCustomerPlace = (
    customerProfile.town ||
    customerProfile.city ||
    customerProfile.district ||
    ''
  ).trim();

  const [selectedLocation, setSelectedLocation] = useState<string>(savedCustomerPlace);
  const [locationInput, setLocationInput] = useState<string>(savedCustomerPlace);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategoryId || 'all');
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<string>('');
  const [searchText, setSearchText] = useState<string>('');
  const [showFilterBar, setShowFilterBar] = useState<boolean>(false);
  const [showAllCatsGrid, setShowAllCatsGrid] = useState<boolean>(false);
  const [visibleShopCount, setVisibleShopCount] = useState<number>(24);
  const deferredSearch = useDeferredValue(searchText);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialCategoryId) {
      setSelectedCategory(initialCategoryId);
      setSelectedSubcategoryId('');
    }
  }, [initialCategoryId]);

  const [userEditedLocation, setUserEditedLocation] = useState(false);
  useEffect(() => {
    if (!userEditedLocation && !selectedLocation && savedCustomerPlace) {
      setSelectedLocation(savedCustomerPlace);
      setLocationInput(savedCustomerPlace);
    }
  }, [savedCustomerPlace, userEditedLocation, selectedLocation]);

  useEffect(() => {
    setVisibleShopCount(24);
    rightPaneRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [selectedCategory]);

  useEffect(() => {
    setSelectedSubcategoryId('');
    setVisibleShopCount(24);
  }, [selectedLocation, deferredSearch]);

  useEffect(() => {
    if (showFilterBar) {
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [showFilterBar]);

  const orderedCategories = useMemo<ShopCategoryDefinition[]>(() => {
    const byId = new Map(SHOP_CATEGORIES.map((c) => [c.id, c]));
    const sorted: ShopCategoryDefinition[] = [];
    for (const id of RAIL_ORDER) {
      const found = byId.get(id);
      if (found) {
        sorted.push(found);
        byId.delete(id);
      }
    }
    for (const leftover of byId.values()) {
      sorted.push(leftover);
    }
    return sorted;
  }, []);

  // Customer Portal strict rule: ONLY Approved & Active Retailer storefronts — zero distributors
  const discovery = useMemo(
    () =>
      buildCityCategoryDiscoveryResults({
        shops,
        distributors: [],
        viewerRole: 'customer',
        allowDistributors: false,
        businessTypeFilter: 'retailer',
        selectedLocation,
        selectedCategory,
        searchQuery: deferredSearch,
      }),
    [shops, selectedLocation, selectedCategory, deferredSearch]
  );

  const selectedCategoryDef = SHOP_CATEGORIES.find((c) => c.id === selectedCategory);
  const selectedCategoryLabel = selectedCategoryDef
    ? getLocalizedCategoryLabel(selectedCategoryDef, language).primary
    : '';

  const subcategories = useMemo(
    () => (selectedCategory !== 'all' ? getCategorySubcategories(selectedCategory) : []),
    [selectedCategory]
  );

  const activeSubcategory = subcategories.find((s) => s.id === selectedSubcategoryId);

  const filteredDiscoveryItems = useMemo(() => {
    if (!activeSubcategory) return discovery.items;
    const kwList = [
      activeSubcategory.nameEn,
      activeSubcategory.nameHi,
      activeSubcategory.id,
      ...activeSubcategory.keywords,
    ]
      .map((k) => k.toLowerCase().trim())
      .filter(Boolean);

    return discovery.items.filter((item) => {
      const shop = item.shop;
      const haystack = [
        item.name,
        item.primaryCategoryLabel,
        shop?.shopType || '',
        shop?.bio || '',
        ...(shop?.materials || []).flatMap((m) => [
          m.name,
          m.subcategory || '',
          m.type || '',
          m.brand || '',
        ]),
      ]
        .join(' ')
        .toLowerCase();
      return kwList.some((kw) => haystack.includes(kw));
    });
  }, [discovery.items, activeSubcategory]);

  const featuredProducts = useMemo(() => {
    const out: Array<{ product: MaterialItem; shop: Shop; discountPct: number }> = [];
    const seen = new Set<string>();
    const kwList = activeSubcategory
      ? [
          activeSubcategory.nameEn,
          activeSubcategory.nameHi,
          activeSubcategory.id,
          ...activeSubcategory.keywords,
        ]
          .map((k) => k.toLowerCase().trim())
          .filter(Boolean)
      : [];

    for (const item of filteredDiscoveryItems) {
      const shop = item.shop;
      if (!shop || !Array.isArray(shop.materials)) continue;
      for (const mat of shop.materials) {
        if (!mat || mat.listed === false) continue;
        if (seen.has(`${shop.id}:${mat.id}`)) continue;
        if (kwList.length > 0) {
          const text = `${mat.name} ${mat.subcategory || ''} ${mat.type || ''} ${mat.brand || ''} ${mat.description || ''}`.toLowerCase();
          if (!kwList.some((kw) => text.includes(kw))) continue;
        }
        seen.add(`${shop.id}:${mat.id}`);
        const price = Number(mat.finalPrice ?? mat.saleRate ?? 0);
        const mrp = Number(mat.mrp ?? 0);
        const discountPct =
          mrp > price && price > 0 ? Math.min(90, Math.round(((mrp - price) / mrp) * 100)) : 0;
        out.push({ product: mat, shop, discountPct });
      }
    }

    // Prioritize items that have real uploaded photos
    out.sort((a, b) => {
      const aImg = a.product.photoUrl || a.product.photoUrls?.[0] ? 1 : 0;
      const bImg = b.product.photoUrl || b.product.photoUrls?.[0] ? 1 : 0;
      if (bImg !== aImg) return bImg - aImg;
      return b.discountPct - a.discountPct;
    });

    return out.slice(0, selectedCategory === 'all' ? 9 : 12);
  }, [filteredDiscoveryItems, activeSubcategory, selectedCategory]);

  const handleApplyLocationText = (raw: string) => {
    setUserEditedLocation(true);
    setLocationInput(raw);
    setSelectedLocation(raw.trim());
  };

  const handlePickLocation = (displayName: string) => {
    setUserEditedLocation(true);
    setLocationInput(displayName);
    setSelectedLocation(displayName);
  };

  const handleClearLocation = () => {
    setUserEditedLocation(true);
    setLocationInput('');
    setSelectedLocation('');
  };

  const handleSelectCategory = (catId: string) => {
    setSelectedCategory(catId);
    setSelectedSubcategoryId('');
    setShowAllCatsGrid(false);
  };

  const handleInspectRetailer = (item: DiscoveryBusinessItem) => {
    if (item.businessType === 'retailer' && item.shop) {
      onOpenRetailerShop(item.shop);
    }
  };

  const handleProductClick = (product: MaterialItem, shop: Shop) => {
    if (onSelectProduct) {
      onSelectProduct(product, shop);
      return;
    }
    onOpenRetailerShop(shop);
  };

  const popularTiles = useMemo(
    () => [
      { id: 'kirana', label: isHi ? 'किराना स्टोर' : 'Grocery', count: discovery.categoryCounts.kirana ?? 0 },
      { id: 'clothing', label: isHi ? 'फ़ैशन' : 'Fashion', count: discovery.categoryCounts.clothing ?? 0 },
      { id: 'mobile', label: isHi ? 'मोबाइल' : 'Mobiles', count: discovery.categoryCounts.mobile ?? 0 },
      { id: 'electronics', label: isHi ? 'इलेक्ट्रॉनिक' : 'Electronics', count: discovery.categoryCounts.electronics ?? 0 },
      { id: 'furniture', label: isHi ? 'होम व किचन' : 'Home & Kitchen', count: discovery.categoryCounts.furniture ?? 0 },
      { id: 'building_material', label: isHi ? 'निर्माण सामग्री' : 'Building', count: discovery.categoryCounts.building_material ?? 0 },
    ],
    [isHi, discovery.categoryCounts]
  );

  const visibleShops = filteredDiscoveryItems.slice(0, visibleShopCount);
  const activeFilterCount = (selectedLocation ? 1 : 0) + (searchText.trim() ? 1 : 0);

  return (
    <div className="flex flex-col bg-white lg:rounded-2xl lg:border lg:border-slate-200/90 lg:overflow-hidden h-[calc(100dvh-76px)] lg:h-[calc(100dvh-96px)]">
      {/* Sticky Top Header — mirrors crisp "All Categories" bar with Search & Cart */}
      <div className="shrink-0 bg-white border-b border-slate-200/80 px-4 h-14 flex items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-2">
          <h2 className="font-display text-[20px] sm:text-xl font-bold tracking-tight text-slate-900 truncate">
            {isHi ? 'सभी श्रेणियाँ' : 'All Categories'}
          </h2>
          {selectedLocation && (
            <button
              type="button"
              onClick={() => setShowFilterBar((prev) => !prev)}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-[#0B47B8] hover:underline cursor-pointer truncate max-w-[180px]"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{selectedLocation}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowFilterBar((prev) => !prev)}
            aria-label={isHi ? 'खोजें या क्षेत्र बदलें' : 'Search or change area'}
            className={`relative min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              showFilterBar || activeFilterCount > 0
                ? 'bg-[#EAF1FF] text-[#0B47B8]'
                : 'text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Search className="w-[22px] h-[22px]" strokeWidth={2.1} />
          </button>

          {onOpenCart && (
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={isHi ? 'कार्ट खोलें' : 'Open Cart'}
              className="relative min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-slate-900 hover:bg-slate-100 cursor-pointer transition-colors"
            >
              <ShoppingCart className="w-[22px] h-[22px]" strokeWidth={2.1} />
              {cartCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Inline Search + City/Area Filter Drawer */}
      {showFilterBar && (
        <div className="shrink-0 bg-[#F7F9FC] border-b border-slate-200 px-3 sm:px-4 py-3 space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={t('cityDisc.searchPlaceholder')}
                className="w-full min-h-[42px] pl-9 pr-9 rounded-xl border border-slate-300 bg-white focus:border-[#0B47B8] text-sm text-slate-900 outline-none"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  aria-label={t('common.clear')}
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="relative flex-1">
              <MapPin className="w-4 h-4 text-[#0B47B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="city-discovery-input"
                type="text"
                list="opm-dynamic-cities-list"
                value={locationInput}
                onChange={(e) => handleApplyLocationText(e.target.value)}
                placeholder={
                  isHi
                    ? 'गाँव, कस्बा, शहर या जिला लिखें...'
                    : 'Village, town, city or district...'
                }
                className="w-full min-h-[42px] pl-9 pr-9 rounded-xl border border-slate-300 bg-white focus:border-[#0B47B8] text-sm text-slate-900 outline-none"
              />
              <datalist id="opm-dynamic-cities-list">
                {discovery.availableLocations.map((loc) => (
                  <option
                    key={loc.key}
                    value={loc.displayName}
                    label={loc.stateDisplay ? `${loc.displayName}, ${loc.stateDisplay}` : loc.displayName}
                  />
                ))}
              </datalist>
              {locationInput && (
                <button
                  type="button"
                  onClick={handleClearLocation}
                  aria-label={t('common.clear')}
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={handleClearLocation}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                !selectedLocation
                  ? 'bg-[#0B47B8] border-[#0B47B8] text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isHi
                ? `सभी क्षेत्र (${discovery.allEligibleItems.length})`
                : `All Areas (${discovery.allEligibleItems.length})`}
            </button>
            {savedCustomerPlace && (
              <button
                type="button"
                onClick={() => handlePickLocation(savedCustomerPlace)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedLocation.toLowerCase() === savedCustomerPlace.toLowerCase()
                    ? 'bg-[#0B47B8] border-[#0B47B8] text-white'
                    : 'bg-white border-slate-200 text-[#0B47B8] hover:bg-[#EAF1FF]'
                }`}
              >
                {savedCustomerPlace}
              </button>
            )}
            {discovery.availableLocations.slice(0, 12).map((loc) => {
              const isActive =
                selectedLocation.trim().toLowerCase() === loc.displayName.toLowerCase() ||
                selectedLocation.trim().toLowerCase() === loc.key;
              return (
                <button
                  key={loc.key}
                  type="button"
                  onClick={() => handlePickLocation(loc.displayName)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    isActive
                      ? 'bg-[#0B47B8] border-[#0B47B8] text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {loc.displayName} ({loc.retailerCount})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Two-Pane Split Layout: Left Vertical Category Rail + Right Scrollable Pane */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Vertical Rail */}
        <aside
          aria-label={isHi ? 'श्रेणी सूची' : 'Category list'}
          className="w-[88px] sm:w-[104px] lg:w-[132px] shrink-0 bg-[#F2F4F8] border-r border-slate-200/70 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-4"
        >
          {/* Top "For You" Tab */}
          <button
            type="button"
            onClick={() => handleSelectCategory('all')}
            aria-current={selectedCategory === 'all' ? 'true' : undefined}
            className={`relative w-full py-3 px-1.5 flex flex-col items-center justify-center gap-1.5 border-b border-slate-200/60 transition-colors cursor-pointer min-h-[82px] ${
              selectedCategory === 'all'
                ? 'bg-white text-[#0B47B8]'
                : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
            }`}
          >
            {selectedCategory === 'all' && (
              <span
                aria-hidden="true"
                className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#0B47B8]"
              />
            )}
            <span
              className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
                selectedCategory === 'all' ? 'bg-[#E6F0FF] text-[#0B47B8]' : 'bg-white/80 text-[#0B47B8]'
              }`}
            >
              <ShoppingBag className="w-6 h-6" strokeWidth={2.1} />
            </span>
            <span
              className={`text-[11px] leading-tight text-center tracking-tight ${
                selectedCategory === 'all' ? 'font-bold text-[#0B47B8]' : 'font-medium text-slate-600'
              }`}
            >
              {isHi ? 'आपके लिए' : 'For You'}
            </span>
          </button>

          {/* Real OPM MART Categories */}
          {orderedCategories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            const visual = getCategoryVisual(cat.id);
            const shortLabel = isHi ? visual.shortHi : visual.shortEn;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleSelectCategory(cat.id)}
                aria-current={isSelected ? 'true' : undefined}
                className={`relative w-full py-3 px-1.5 flex flex-col items-center justify-center gap-1.5 border-b border-slate-200/60 transition-colors cursor-pointer min-h-[84px] ${
                  isSelected
                    ? 'bg-white text-[#0B47B8]'
                    : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
                }`}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#0B47B8]"
                  />
                )}
                <div
                  className={`w-12 h-12 rounded-xl overflow-hidden shrink-0 transition-transform ${
                    isSelected ? 'ring-1 ring-[#0B47B8]/25 scale-[1.03]' : ''
                  }`}
                >
                  <CategoryTileGraphic
                    categoryId={cat.id}
                    alt={shortLabel}
                    iconClass="w-5 h-5"
                  />
                </div>
                <span
                  className={`text-[11px] leading-tight text-center line-clamp-2 ${
                    isSelected ? 'font-bold text-[#0B47B8]' : 'font-medium text-slate-600'
                  }`}
                >
                  {shortLabel}
                </span>
              </button>
            );
          })}
        </aside>

        {/* Right Independently Scrollable Content Pane */}
        <div
          ref={rightPaneRef}
          className="flex-1 min-w-0 bg-white overflow-y-auto px-3.5 sm:px-5 lg:px-6 pt-4 pb-8 space-y-6"
        >
          {/* Compact Active Area Context Row (shown only when filtered by location or search) */}
          {(selectedLocation || searchText.trim()) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 text-xs">
              <div className="text-slate-600 min-w-0 truncate tabular-nums">
                {selectedLocation ? (
                  <>
                    <span className="font-semibold text-slate-900">{selectedLocation}</span>
                    <span aria-hidden="true"> · </span>
                  </>
                ) : null}
                <span>
                  {isHi
                    ? `${filteredDiscoveryItems.length} दुकानें`
                    : `${filteredDiscoveryItems.length} shops`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleClearLocation();
                  setSearchText('');
                  setSelectedSubcategoryId('');
                }}
                className="font-bold text-[#0B47B8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t('cityDisc.resetFilters')}
              </button>
            </div>
          )}

          {selectedCategory === 'all' ? (
            <>
              {/* Section 1: Popular Store (3-col visual square tiles matching screenshot) */}
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display font-bold text-[17px] sm:text-lg text-slate-900 tracking-tight">
                    {isHi ? 'लोकप्रिय स्टोर' : 'Popular Store'}
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {isHi
                      ? `${discovery.retailerCount} सक्रिय`
                      : `${discovery.retailerCount} active`}
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-3 gap-y-4">
                  {popularTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => handleSelectCategory(tile.id)}
                      className="group flex flex-col items-center gap-1.5 text-center cursor-pointer active:scale-[0.97] transition-transform"
                    >
                      <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-[#F3F6FA]">
                        <CategoryTileGraphic
                          categoryId={tile.id}
                          alt={tile.label}
                          iconClass="w-7 h-7"
                        />
                        {tile.count > 0 && (
                          <span className="absolute bottom-0 inset-x-0 bg-[#0B6B53] text-white text-[10px] font-bold tracking-wide py-0.5 leading-tight truncate px-1 tabular-nums">
                            {isHi ? `${tile.count} दुकानें` : `${tile.count} SHOPS`}
                          </span>
                        )}
                      </div>
                      <span className="text-[12px] font-medium text-slate-800 leading-tight line-clamp-2 group-hover:text-[#0B47B8]">
                        {tile.label}
                      </span>
                    </button>
                  ))}

                  {/* 15 KM Nearby Delivery Tile */}
                  <button
                    type="button"
                    onClick={onOpenNearby15Km}
                    className="group flex flex-col items-center gap-1.5 text-center cursor-pointer active:scale-[0.97] transition-transform"
                  >
                    <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-[#EAF2FF] flex items-center justify-center">
                      <MapPin className="w-8 h-8 text-[#0B47B8]" strokeWidth={1.9} />
                      <span className="absolute bottom-0 inset-x-0 bg-[#0B6B53] text-white text-[10px] font-bold tracking-wide py-0.5 leading-tight truncate px-1">
                        {isHi ? '१५ किमी' : '15 KM LIVE'}
                      </span>
                    </div>
                    <span className="text-[12px] font-medium text-slate-800 leading-tight line-clamp-2 group-hover:text-[#0B47B8]">
                      {isHi ? 'नज़दीकी डिलीवरी' : 'Nearby Delivery'}
                    </span>
                  </button>

                  {/* Dairy & Fresh Produce Shortcut */}
                  <button
                    type="button"
                    onClick={() => handleSelectCategory('dairy')}
                    className="group flex flex-col items-center gap-1.5 text-center cursor-pointer active:scale-[0.97] transition-transform"
                  >
                    <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-blue-50 flex items-center justify-center">
                      <Milk className="w-8 h-8 text-blue-700" strokeWidth={1.9} />
                    </div>
                    <span className="text-[12px] font-medium text-slate-800 leading-tight line-clamp-2 group-hover:text-[#0B47B8]">
                      {isHi ? 'डेयरी व दूध' : 'Dairy & Milk'}
                    </span>
                  </button>

                  {/* View All Circular Arrow Tile (mirrors screenshot!) */}
                  <button
                    type="button"
                    onClick={() => setShowAllCatsGrid((prev) => !prev)}
                    className="group flex flex-col items-center gap-1.5 text-center cursor-pointer active:scale-[0.97] transition-transform"
                  >
                    <div className="w-full aspect-square rounded-full bg-[#EEF2FA] group-hover:bg-[#E0E8F9] flex items-center justify-center transition-colors">
                      <ArrowDown
                        className={`w-7 h-7 text-[#0B47B8] transition-transform duration-200 ${
                          showAllCatsGrid ? 'rotate-180' : ''
                        }`}
                        strokeWidth={2}
                      />
                    </div>
                    <span className="text-[12px] font-medium text-slate-800 leading-tight">
                      {showAllCatsGrid
                        ? isHi
                          ? 'कम दिखाएँ'
                          : 'Show Less'
                        : isHi
                          ? 'सभी देखें'
                          : 'View All'}
                    </span>
                  </button>
                </div>
              </section>

              {/* Expanded Complete Categories Grid when View All is tapped */}
              {showAllCatsGrid && (
                <section className="space-y-3 pt-1">
                  <h3 className="font-display font-bold text-[16px] text-slate-900 tracking-tight">
                    {isHi ? 'अन्य सभी श्रेणियाँ' : 'All Store Categories'}
                  </h3>
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-3 gap-y-4">
                    {orderedCategories.map((cat) => {
                      const visual = getCategoryVisual(cat.id);
                      const label = isHi ? visual.shortHi : visual.shortEn;
                      const count = discovery.categoryCounts[cat.id] ?? 0;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleSelectCategory(cat.id)}
                          className="group flex flex-col items-center gap-1.5 text-center cursor-pointer active:scale-[0.97] transition-transform"
                        >
                          <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-[#F3F6FA]">
                            <CategoryTileGraphic categoryId={cat.id} alt={label} />
                            {count > 0 && (
                              <span className="absolute bottom-0 inset-x-0 bg-[#0B47B8]/90 text-white text-[9px] font-bold py-0.5 tabular-nums">
                                {count}
                              </span>
                            )}
                          </div>
                          <span className="text-[12px] font-medium text-slate-800 leading-tight line-clamp-2 group-hover:text-[#0B47B8]">
                            {label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Section 2: Featured Products from Real Approved Local Shops */}
              {featuredProducts.length > 0 && (
                <section className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-[17px] sm:text-lg text-slate-900 tracking-tight">
                      {isHi ? 'लोकप्रिय स्थानीय उत्पाद' : 'Featured Local Products'}
                    </h3>
                    <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {isHi
                        ? `${featuredProducts.length} आइटम`
                        : `${featuredProducts.length} items`}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-3 gap-y-4">
                    {featuredProducts.map(({ product, shop, discountPct }) => {
                      const imgSrc = product.photoUrl || product.photoUrls?.[0] || '';
                      const price = Number(product.finalPrice ?? product.saleRate ?? 0);
                      return (
                        <button
                          key={`${shop.id}-${product.id}`}
                          type="button"
                          onClick={() => handleProductClick(product, shop)}
                          className="group flex flex-col items-center gap-1.5 text-center cursor-pointer active:scale-[0.97] transition-transform"
                        >
                          <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-[#F3F6FA]">
                            {imgSrc ? (
                              <img
                                src={imgSrc}
                                alt={product.name}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-400">
                                <ShoppingBag className="w-7 h-7" strokeWidth={1.6} />
                              </div>
                            )}
                            {discountPct > 0 ? (
                              <span className="absolute bottom-0 inset-x-0 bg-[#0B6B53] text-white text-[10px] font-bold tracking-wide py-0.5 leading-tight tabular-nums truncate px-1">
                                {discountPct}% OFF
                              </span>
                            ) : product.stock > 0 ? (
                              <span className="absolute bottom-0 inset-x-0 bg-slate-900/75 text-white text-[9px] font-semibold tracking-wide py-0.5 leading-tight truncate px-1">
                                {isHi ? 'उपलब्ध' : 'IN STOCK'}
                              </span>
                            ) : null}
                          </div>
                          <span className="text-[11px] font-medium text-slate-800 leading-tight line-clamp-2 w-full group-hover:text-[#0B47B8]">
                            {product.name}
                          </span>
                          {price > 0 && (
                            <span className="text-[11px] font-bold text-slate-900 tabular-nums -mt-0.5">
                              ₹{Math.round(price).toLocaleString('en-IN')}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          ) : (
            /* Selected Category Right Pane */
            <>
              <div className="flex items-start justify-between gap-2 pb-1">
                <div className="min-w-0">
                  <h3 className="font-display font-bold text-lg text-slate-900 leading-tight truncate">
                    {selectedCategoryLabel || (isHi ? 'श्रेणी' : 'Category')}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {isHi
                      ? `${filteredDiscoveryItems.length} स्वीकृत दुकानें`
                      : `${filteredDiscoveryItems.length} approved shops`}
                    {featuredProducts.length > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>
                          {isHi
                            ? `${featuredProducts.length} उत्पाद`
                            : `${featuredProducts.length} products`}
                        </span>
                      </>
                    )}
                  </p>
                </div>
                {activeSubcategory && (
                  <button
                    type="button"
                    onClick={() => setSelectedSubcategoryId('')}
                    className="text-xs font-bold text-[#0B47B8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isHi ? 'सभी उप-श्रेणियाँ' : 'All items'}
                  </button>
                )}
              </div>

              {/* Subcategories 3-Column Visual Grid */}
              {subcategories.length > 0 && (
                <section className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-500 tracking-wide">
                    {isHi ? 'उप-श्रेणियाँ' : 'Subcategories'}
                  </h4>
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-2.5 gap-y-3">
                    {subcategories.map((sub) => {
                      const active = selectedSubcategoryId === sub.id;
                      const label = isHi ? sub.nameHi : sub.nameEn;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() =>
                            setSelectedSubcategoryId((prev) => (prev === sub.id ? '' : sub.id))
                          }
                          className="group flex flex-col items-center gap-1.5 text-center cursor-pointer active:scale-[0.97] transition-transform"
                        >
                          <div
                            className={`w-full aspect-square rounded-2xl overflow-hidden flex items-center justify-center p-2 transition-colors border ${
                              active
                                ? 'bg-[#E8F0FF] border-[#0B47B8] text-[#0B47B8]'
                                : 'bg-[#F3F6FA] border-transparent text-slate-700 group-hover:bg-slate-200/70'
                            }`}
                          >
                            <span className="font-display font-bold text-lg text-[#0B47B8]/80 select-none">
                              {label.slice(0, 2).toUpperCase()}
                            </span>
                          </div>
                          <span
                            className={`text-[11px] leading-tight line-clamp-2 ${
                              active ? 'font-bold text-[#0B47B8]' : 'font-medium text-slate-700'
                            }`}
                          >
                            {label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Category Products Grid */}
              {featuredProducts.length > 0 && (
                <section className="space-y-3">
                  <h4 className="font-display font-bold text-[15px] text-slate-900">
                    {isHi ? 'उपलब्ध उत्पाद' : 'Available Products'}
                  </h4>
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-3 gap-y-4">
                    {featuredProducts.map(({ product, shop, discountPct }) => {
                      const imgSrc = product.photoUrl || product.photoUrls?.[0] || '';
                      const price = Number(product.finalPrice ?? product.saleRate ?? 0);
                      return (
                        <button
                          key={`${shop.id}-${product.id}`}
                          type="button"
                          onClick={() => handleProductClick(product, shop)}
                          className="group flex flex-col items-center gap-1.5 text-center cursor-pointer active:scale-[0.97] transition-transform"
                        >
                          <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-[#F3F6FA]">
                            {imgSrc ? (
                              <img
                                src={imgSrc}
                                alt={product.name}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-400">
                                <ShoppingBag className="w-6 h-6" strokeWidth={1.6} />
                              </div>
                            )}
                            {discountPct > 0 && (
                              <span className="absolute bottom-0 inset-x-0 bg-[#0B6B53] text-white text-[10px] font-bold py-0.5 tabular-nums truncate px-1">
                                {discountPct}% OFF
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-medium text-slate-800 leading-tight line-clamp-2 w-full">
                            {product.name}
                          </span>
                          {price > 0 && (
                            <span className="text-[11px] font-bold text-slate-900 tabular-nums -mt-0.5">
                              ₹{Math.round(price).toLocaleString('en-IN')}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}

          {/* Approved Retailer Shops Section (Real Firestore Data Only) */}
          <section className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-[17px] sm:text-lg text-slate-900 tracking-tight">
                {selectedCategory === 'all'
                  ? isHi
                    ? 'सत्यापित ख़ुदरा दुकानें'
                    : 'Verified Local Shops'
                  : isHi
                    ? 'इस श्रेणी की दुकानें'
                    : 'Shops in This Category'}
              </h3>
            </div>

            {shopsLoading && discovery.allEligibleItems.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#0B47B8]" />
                <p className="text-xs font-medium text-slate-600">{t('home.findingNearby')}</p>
              </div>
            ) : filteredDiscoveryItems.length === 0 ? (
              <div
                data-testid="city-discovery-empty"
                className="rounded-2xl bg-[#F7F9FC] border border-slate-200/80 p-6 text-center space-y-2.5"
              >
                <div className="w-11 h-11 rounded-2xl bg-white text-[#0B47B8] flex items-center justify-center mx-auto">
                  <Store className="w-5 h-5" />
                </div>
                <h4 className="font-display font-bold text-sm text-slate-900">
                  {t('cityDisc.noShopsTitle')}
                </h4>
                <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                  {selectedLocation
                    ? isHi
                      ? `वर्तमान में ${selectedLocation}${selectedCategoryLabel ? ` (${selectedCategoryLabel})` : ''} में कोई स्वीकृत दुकान उपलब्ध नहीं है।`
                      : `No approved retailer shop is currently registered in ${selectedLocation}${selectedCategoryLabel ? ` (${selectedCategoryLabel})` : ''}.`
                    : t('cityDisc.noShopsDesc')}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {selectedSubcategoryId && (
                    <button
                      type="button"
                      onClick={() => setSelectedSubcategoryId('')}
                      className="px-3.5 py-2 rounded-xl bg-[#0B47B8] text-white text-xs font-bold cursor-pointer"
                    >
                      {isHi ? 'उप-श्रेणी हटाएँ' : 'Clear Subcategory'}
                    </button>
                  )}
                  {selectedCategory !== 'all' && (
                    <button
                      type="button"
                      onClick={() => handleSelectCategory('all')}
                      className="px-3.5 py-2 rounded-xl bg-[#0B47B8] text-white text-xs font-bold cursor-pointer"
                    >
                      {isHi ? 'सभी श्रेणियाँ देखें' : 'All Categories'}
                    </button>
                  )}
                  {selectedLocation && (
                    <button
                      type="button"
                      onClick={handleClearLocation}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      {isHi ? 'सभी क्षेत्र देखें' : 'All Areas'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {visibleShops.map((item) => {
                    const shop = item.shop;
                    const shopPhoto = getRetailerShopImage(shop);
                    const authenticLocationLine =
                      formatAuthenticLocationLabel(
                        {
                          villageLocality: item.location.villageLocality,
                          town: item.location.town,
                          city: item.location.cityDisplay,
                          tehsil: item.location.tehsil,
                          district: item.location.districtDisplay,
                          state: item.location.stateDisplay,
                          pincode: item.location.pincode,
                        },
                        { includePincode: false }
                      ) || item.location.cityDisplay;
                    const catDef = SHOP_CATEGORIES.find((c) => c.id === item.categoryIds[0]);
                    const localizedCatLabel = catDef
                      ? getLocalizedCategoryLabel(catDef, language).primary
                      : item.primaryCategoryLabel;
                    const listedCount = (shop?.materials || []).filter((m) => m.listed !== false).length;

                    return (
                      <article
                        key={item.key}
                        onClick={() => handleInspectRetailer(item)}
                        className="rounded-2xl border border-slate-200/90 hover:border-[#0B47B8]/50 bg-white p-3 transition-colors cursor-pointer flex items-center gap-3"
                      >
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#F3F6FA] shrink-0 flex items-center justify-center">
                          {shopPhoto ? (
                            <img
                              src={shopPhoto}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ShopFrontArtwork
                              shopName={item.name}
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1 min-w-0">
                            <h4 className="font-display font-bold text-sm text-slate-900 truncate">
                              {item.name}
                            </h4>
                            {item.verified && (
                              <BadgeCheck className="w-3.5 h-3.5 text-[#0B47B8] shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 truncate">
                            {localizedCatLabel}
                            {listedCount > 0 ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="tabular-nums">
                                  {isHi ? `${listedCount} उत्पाद` : `${listedCount} items`}
                                </span>
                              </>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate">{authenticLocationLine}</span>
                          </p>
                        </div>

                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </article>
                    );
                  })}
                </div>

                {visibleShopCount < filteredDiscoveryItems.length && (
                  <button
                    type="button"
                    onClick={() => setVisibleShopCount((n) => n + 24)}
                    className="w-full py-2.5 rounded-xl bg-[#EEF4FF] hover:bg-[#DFE9FF] text-[#0B47B8] font-bold text-xs cursor-pointer"
                  >
                    {isHi
                      ? `और दुकानें देखें (${filteredDiscoveryItems.length - visibleShopCount} शेष)`
                      : `Show More Shops (${filteredDiscoveryItems.length - visibleShopCount} remaining)`}
                  </button>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
