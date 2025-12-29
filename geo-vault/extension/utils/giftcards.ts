// Reloadly Gift Cards API Integration
// Documentation: https://developers.reloadly.com/gift-cards/introduction

const API_URL = "https://argus-api-gpcu.onrender.com";

// ==========================================
// Types & Interfaces
// ==========================================

export interface GiftCardProduct {
    productId: number;
    productName: string;
    global: boolean;
    supportsPreOrder: boolean;
    status: 'ACTIVE' | 'INACTIVE';
    senderFee: number;
    senderFeePercentage: number;
    discountPercentage: number;
    denominationType: 'FIXED' | 'RANGE';
    recipientCurrencyCode: string;
    minRecipientDenomination: number | null;
    maxRecipientDenomination: number | null;
    senderCurrencyCode: string;
    minSenderDenomination: number | null;
    maxSenderDenomination: number | null;
    fixedRecipientDenominations: number[];
    fixedSenderDenominations: number[];
    fixedRecipientToSenderDenominationsMap: Record<string, number>[];
    logoUrls: string[];
    brand: {
        brandId: number;
        brandName: string;
    };
    category: {
        id: number;
        name: string;
    };
    country: {
        isoName: string;
        name: string;
        flagUrl: string;
    };
    redeemInstruction: {
        concise: string;
        verbose: string;
    };
    additionalRequirements?: {
        userIdRequired: boolean;
    };
}

export interface GiftCardOrder {
    transactionId: number;
    amount: number;
    discount: number;
    currencyCode: string;
    fee: number;
    recipientEmail?: string;
    customIdentifier: string;
    status: 'SUCCESSFUL' | 'PENDING' | 'PROCESSING' | 'REFUNDED' | 'FAILED';
    product: {
        productId: number;
        productName: string;
        countryCode: string;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
        currencyCode: string;
        brand: {
            brandId: number;
            brandName: string;
        };
    };
    smsFee?: number;
    totalFee?: number;
    recipientPhone?: string;
    transactionCreatedTime: string;
    preOrdered: boolean;
    balanceInfo: {
        oldBalance: number;
        newBalance: number;
        cost: number;
        currencyCode: string;
        currencyName: string;
        updatedAt: string;
    };
}

export interface GiftCardRedeemCode {
    cardNumber: string;
    pinCode: string;
    redemptionUrl?: string;
}

export interface GiftCardBalance {
    balance: number;
    currencyCode: string;
    currencyName: string;
    updatedAt: string;
}

export interface GiftCardCountry {
    isoName: string;
    name: string;
    continent: string;
    currencyCode: string;
    currencyName: string;
    currencySymbol: string;
    flag: string;
    callingCodes: string[];
}

export interface GiftCardCategory {
    id: number;
    name: string;
}

export interface OrderGiftCardParams {
    productId: number;
    quantity: number;
    unitPrice: number;
    customIdentifier?: string;
    senderName: string;
    recipientEmail?: string;
    recipientPhone?: {
        countryCode: string;
        phoneNumber: string;
    };
    preOrder?: boolean;
}

export interface GiftCardTransaction {
    transactionId: number;
    amount: number;
    discount: number;
    currencyCode: string;
    fee: number;
    customIdentifier: string;
    status: string;
    product: {
        productId: number;
        productName: string;
        countryCode: string;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
        currencyCode: string;
        brand: {
            brandId: number;
            brandName: string;
        };
    };
    smsFee: number;
    totalFee: number;
    recipientPhone?: string;
    recipientEmail?: string;
    transactionCreatedTime: string;
    preOrdered: boolean;
}

// ==========================================
// API Functions - Proxied through our backend
// ==========================================

/**
 * Get Reloadly account balance
 * Balance is in your account currency (typically USD)
 */
export const getGiftCardBalance = async (): Promise<GiftCardBalance> => {
    const res = await fetch(`${API_URL}/giftcards/balance`);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to fetch gift card balance");
    }
    
    return await res.json();
};

/**
 * Get all available gift card countries
 */
export const getGiftCardCountries = async (): Promise<GiftCardCountry[]> => {
    const res = await fetch(`${API_URL}/giftcards/countries`);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to fetch countries");
    }
    
    return await res.json();
};

/**
 * Get all gift card categories
 */
export const getGiftCardCategories = async (): Promise<GiftCardCategory[]> => {
    const res = await fetch(`${API_URL}/giftcards/categories`);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to fetch categories");
    }
    
    return await res.json();
};

/**
 * Get all gift card products with optional filters
 */
export const getGiftCardProducts = async (params?: {
    productName?: string;
    countryCode?: string;
    categoryId?: number;
    includeRange?: boolean;
    includeFixed?: boolean;
    page?: number;
    size?: number;
}): Promise<GiftCardProduct[]> => {
    const searchParams = new URLSearchParams();
    
    if (params?.productName) searchParams.append('productName', params.productName);
    if (params?.countryCode) searchParams.append('countryCode', params.countryCode);
    if (params?.categoryId) searchParams.append('productCategoryId', params.categoryId.toString());
    if (params?.includeRange !== undefined) searchParams.append('includeRange', params.includeRange.toString());
    if (params?.includeFixed !== undefined) searchParams.append('includeFixed', params.includeFixed.toString());
    if (params?.page) searchParams.append('page', params.page.toString());
    if (params?.size) searchParams.append('size', params.size.toString());
    
    const url = `${API_URL}/giftcards/products${searchParams.toString() ? '?' + searchParams.toString() : ''}`;
    const res = await fetch(url);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to fetch products");
    }
    
    return await res.json();
};

/**
 * Get a specific gift card product by ID
 */
export const getGiftCardProductById = async (productId: number): Promise<GiftCardProduct> => {
    const res = await fetch(`${API_URL}/giftcards/products/${productId}`);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to fetch product");
    }
    
    return await res.json();
};

/**
 * Get products available in a specific country
 */
export const getGiftCardProductsByCountry = async (countryCode: string): Promise<GiftCardProduct[]> => {
    const res = await fetch(`${API_URL}/giftcards/countries/${countryCode}/products`);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to fetch products for country");
    }
    
    return await res.json();
};

/**
 * Search for Visa Vanilla cards (or any prepaid Visa cards)
 */
export const searchVisaVanillaCards = async (countryCode: string = 'US'): Promise<GiftCardProduct[]> => {
    // Search for Visa, Vanilla, and prepaid cards
    const visaProducts = await getGiftCardProducts({ 
        productName: 'Visa', 
        countryCode,
        size: 50
    });
    
    const vanillaProducts = await getGiftCardProducts({ 
        productName: 'Vanilla', 
        countryCode,
        size: 50
    });
    
    // Combine and dedupe
    const allProducts = [...visaProducts, ...vanillaProducts];
    const uniqueProducts = allProducts.filter((product, index, self) => 
        index === self.findIndex((p) => p.productId === product.productId)
    );
    
    // Filter for active products only
    return uniqueProducts.filter(p => p.status === 'ACTIVE');
};

/**
 * Order a gift card
 * Note: Max order per request is $100 unless 2FA and IP whitelisting are enabled
 */
export const orderGiftCard = async (params: OrderGiftCardParams): Promise<GiftCardOrder> => {
    const customIdentifier = params.customIdentifier || `argus-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const res = await fetch(`${API_URL}/giftcards/orders`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            productId: params.productId,
            quantity: params.quantity,
            unitPrice: params.unitPrice,
            customIdentifier,
            senderName: params.senderName,
            recipientEmail: params.recipientEmail,
            recipientPhoneDetails: params.recipientPhone,
            preOrder: params.preOrder || false
        })
    });
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to order gift card");
    }
    
    return await res.json();
};

/**
 * Get the redeem code for a purchased gift card
 */
export const getGiftCardRedeemCode = async (transactionId: number): Promise<GiftCardRedeemCode> => {
    const res = await fetch(`${API_URL}/giftcards/orders/${transactionId}/redeem-code`);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to get redeem code");
    }
    
    return await res.json();
};

/**
 * Get all gift card transactions
 */
export const getGiftCardTransactions = async (params?: {
    page?: number;
    size?: number;
    startDate?: string;
    endDate?: string;
    customIdentifier?: string;
}): Promise<GiftCardTransaction[]> => {
    const searchParams = new URLSearchParams();
    
    if (params?.page) searchParams.append('page', params.page.toString());
    if (params?.size) searchParams.append('size', params.size.toString());
    if (params?.startDate) searchParams.append('startDate', params.startDate);
    if (params?.endDate) searchParams.append('endDate', params.endDate);
    if (params?.customIdentifier) searchParams.append('customIdentifier', params.customIdentifier);
    
    const url = `${API_URL}/giftcards/transactions${searchParams.toString() ? '?' + searchParams.toString() : ''}`;
    const res = await fetch(url);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to fetch transactions");
    }
    
    return await res.json();
};

/**
 * Get a specific transaction by ID
 */
export const getGiftCardTransactionById = async (transactionId: number): Promise<GiftCardTransaction> => {
    const res = await fetch(`${API_URL}/giftcards/transactions/${transactionId}`);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to fetch transaction");
    }
    
    return await res.json();
};

/**
 * Get FX rate for a currency and amount
 */
export const getGiftCardFxRate = async (currencyCode: string, amount: number): Promise<{
    senderCurrency: string;
    senderAmount: number;
    recipientCurrency: string;
    recipientAmount: number;
}> => {
    const res = await fetch(`${API_URL}/giftcards/fx-rate?currencyCode=${currencyCode}&amount=${amount}`);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to get FX rate");
    }
    
    return await res.json();
};

/**
 * Get discounts available on products
 */
export const getGiftCardDiscounts = async (params?: {
    page?: number;
    size?: number;
}): Promise<Array<{
    product: {
        productId: number;
        productName: string;
        countryCode: string;
        global: boolean;
    };
    discountPercentage: number;
}>> => {
    const searchParams = new URLSearchParams();
    
    if (params?.page) searchParams.append('page', params.page.toString());
    if (params?.size) searchParams.append('size', params.size.toString());
    
    const url = `${API_URL}/giftcards/discounts${searchParams.toString() ? '?' + searchParams.toString() : ''}`;
    const res = await fetch(url);
    
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to fetch discounts");
    }
    
    return await res.json();
};

// ==========================================
// Helper Functions
// ==========================================

/**
 * Get the price user pays (in sender currency) for a card denomination
 */
export const calculateCardPrice = (product: GiftCardProduct, denomination: number): number | null => {
    if (product.denominationType === 'FIXED') {
        // Find the corresponding sender denomination
        for (const mapping of product.fixedRecipientToSenderDenominationsMap) {
            const key = Object.keys(mapping)[0];
            if (parseFloat(key) === denomination) {
                return mapping[key];
            }
        }
        return null;
    } else {
        // For RANGE type, use the exchange rate
        if (product.minRecipientDenomination && product.maxRecipientDenomination) {
            if (denomination >= product.minRecipientDenomination && denomination <= product.maxRecipientDenomination) {
                // Calculate using the exchange rate if available
                // senderAmount = denomination * (senderFee rate or exchange rate)
                return denomination; // Simplified - actual calculation would need FX rate
            }
        }
        return null;
    }
};

/**
 * Format currency amount with symbol
 */
export const formatGiftCardAmount = (amount: number, currencyCode: string): string => {
    const symbols: Record<string, string> = {
        'USD': '$',
        'EUR': '€',
        'GBP': '£',
        'CAD': 'C$',
        'AUD': 'A$',
        'NGN': '₦',
        'INR': '₹',
        'JPY': '¥',
    };
    
    const symbol = symbols[currencyCode] || currencyCode + ' ';
    return `${symbol}${amount.toFixed(2)}`;
};

/**
 * Get status color for transaction status
 */
export const getTransactionStatusColor = (status: string): string => {
    switch (status) {
        case 'SUCCESSFUL':
            return '#00ff88';
        case 'PENDING':
        case 'PROCESSING':
            return '#ffaa00';
        case 'FAILED':
        case 'REFUNDED':
            return '#ff4444';
        default:
            return '#888888';
    }
};

/**
 * Check if product is a prepaid Visa/Vanilla card
 */
export const isPrepaidCard = (product: GiftCardProduct): boolean => {
    const prepaidKeywords = ['visa', 'vanilla', 'mastercard', 'prepaid', 'virtual'];
    const name = product.productName.toLowerCase();
    const brandName = product.brand.brandName.toLowerCase();
    
    return prepaidKeywords.some(keyword => 
        name.includes(keyword) || brandName.includes(keyword)
    );
};
