
import { PAYHERO_CONFIG } from '../constants';
import { PayHeroResponse } from '../types';

export const initiatePayment = async (amount: number, phone: string, reference: string): Promise<PayHeroResponse> => {
  let formattedPhone = phone.replace(/\s+/g, '').replace('+', '');
  
  if (formattedPhone.startsWith('0')) {
    formattedPhone = `254${formattedPhone.substring(1)}`;
  } else if (!formattedPhone.startsWith('254')) {
    formattedPhone = `254${formattedPhone}`;
  }

  const payload = {
    amount: amount, 
    phone_number: formattedPhone,
    channel_id: parseInt(PAYHERO_CONFIG.CHANNEL_ID, 10),
    provider: PAYHERO_CONFIG.PROVIDER,
    external_reference: reference,
    callback_url: PAYHERO_CONFIG.CALLBACK_URL
  };

  try {
    const response = await fetch(`${PAYHERO_CONFIG.BASE_URL}/payments`, {
      method: 'POST',
      mode: 'cors',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': PAYHERO_CONFIG.AUTH_TOKEN,
        'Accept': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (!response.ok) {
      return {
        success: false,
        status: 'Failed',
        reference: reference,
        message: data.error_message || data.message || `API Error (${response.status})`
      };
    }

    return {
      success: true,
      status: data.status || 'Success',
      reference: reference,
      checkout_id: data.id || data.checkout_id || data.payment_id,
      message: data.message || 'STK Push sent! Please check your phone.'
    };
  } catch (error: any) {
    console.error("PayHero Initiation Network Error:", error);
    return {
      success: false,
      status: 'Error',
      reference: reference,
      message: error.message === 'Failed to fetch' 
        ? 'Gateway connection blocked. Please ensure you have an active internet connection or try manual verification.'
        : 'Network error. Please try again later.'
    };
  }
};

export interface StatusResult {
  status: string;
  transactionCode?: string;
  raw?: any;
}

const extractTransactionCode = (data: any): string | undefined => {
  return data.mpesa_code || 
         data.mpesa_receipt_number ||
         data.transaction_code || 
         data.mpesa_reference || 
         data.provider_reference || 
         data.checkout_id || 
         data.reference ||
         data.external_reference;
};

const SUCCESS_STATUSES = ['success', 'successful', 'confirmed', 'complete', 'completed', 'paid', 'settled', 'paymentreceived'];
const FAILURE_STATUSES = ['failed', 'cancelled', 'canceled', 'rejected', 'declined', 'expired'];

export const checkPaymentStatus = async (reference: string, checkoutId?: string, amount?: number, phone?: string): Promise<StatusResult> => {
  try {
    const response = await fetch(`${PAYHERO_CONFIG.BASE_URL}/payments`, {
      method: 'GET',
      mode: 'cors',
      headers: { 
        'Authorization': PAYHERO_CONFIG.AUTH_TOKEN,
        'Accept': 'application/json'
      }
    });

    if (response.ok) {
      const data = await response.json();
      const results = Array.isArray(data) ? data : (data.results || []);
      
      const refMatch = results.find((r: any) => {
        const rRef = String(r.external_reference || r.reference || '').trim();
        const targetRef = reference.trim();
        return rRef === targetRef || (checkoutId && String(r.checkout_id || r.id) === String(checkoutId));
      });

      if (refMatch) {
        const s = String(refMatch.status).toLowerCase();
        if (SUCCESS_STATUSES.includes(s)) {
          return { status: 'Successful', transactionCode: extractTransactionCode(refMatch), raw: refMatch };
        }
        if (FAILURE_STATUSES.includes(s)) {
          return { status: s.includes('cancel') ? 'Cancelled' : 'Failed', raw: refMatch };
        }
      }

      if (amount && phone) {
        let formattedPhone = phone.replace(/\D/g, '');
        if (formattedPhone.startsWith('0')) formattedPhone = `254${formattedPhone.substring(1)}`;
        else if (!formattedPhone.startsWith('254')) formattedPhone = `254${formattedPhone}`;

        const phoneAmountMatch = results.find((r: any) => {
          const rPhone = String(r.phone_number || r.phone || '').replace(/\D/g, '');
          const rAmount = parseFloat(r.amount);
          const rStatus = String(r.status).toLowerCase();
          const phoneMatch = rPhone.includes(formattedPhone) || formattedPhone.includes(rPhone);
          const amountMatch = Math.abs(rAmount - amount) < 1;
          const statusMatch = SUCCESS_STATUSES.includes(rStatus);
          return phoneMatch && amountMatch && statusMatch;
        });

        if (phoneAmountMatch) {
          return { status: 'Successful', transactionCode: extractTransactionCode(phoneAmountMatch), raw: phoneAmountMatch };
        }
      }
    }
    return { status: 'Pending' };
  } catch (error) {
    console.error("Status Poll Error:", error);
    return { status: 'Pending' }; // Silently fail and stay in pending for polling
  }
};

export const searchByTransactionCode = async (code: string): Promise<StatusResult | null> => {
  try {
    const response = await fetch(`${PAYHERO_CONFIG.BASE_URL}/payments`, {
      method: 'GET',
      mode: 'cors',
      headers: { 
        'Authorization': PAYHERO_CONFIG.AUTH_TOKEN,
        'Accept': 'application/json'
      }
    });

    if (response.ok) {
      const data = await response.json();
      const results = Array.isArray(data) ? data : (data.results || []);
      const trimmedCode = code.trim().toUpperCase();
      
      const match = results.find((r: any) => {
        const rCode = String(extractTransactionCode(r) || '').toUpperCase();
        return rCode === trimmedCode;
      });
      
      if (match) {
        const s = String(match.status).toLowerCase();
        if (SUCCESS_STATUSES.includes(s)) {
           return { status: 'Successful', transactionCode: extractTransactionCode(match) };
        }
      }
    }
    return null;
  } catch (error) {
    return null;
  }
};
