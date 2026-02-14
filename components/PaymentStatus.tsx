
import React, { useState, useEffect, useRef } from 'react';
import { Booking } from '../types';
import { checkPaymentStatus, searchByTransactionCode } from '../services/payhero';

interface PaymentStatusProps {
  booking: Booking;
  onConfirm: (transactionCode?: string) => void;
  onCancel: () => void;
  onFail: () => void;
}

const PaymentStatus: React.FC<PaymentStatusProps> = ({ booking, onConfirm, onCancel, onFail }) => {
  const [step, setStep] = useState(1);
  const [error, setError] = useState('');
  const [attempts, setAttempts] = useState(0);
  const attemptsRef = useRef(0);
  const [transactionCode, setTransactionCode] = useState<string | undefined>(undefined);
  const [manualCode, setManualCode] = useState('');
  const [isVerifyingManual, setIsVerifyingManual] = useState(false);
  const [manualError, setManualError] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [isGatewayDown, setIsGatewayDown] = useState(false);

  const pollStatus = async (force = false) => {
    if (isPolling && !force) return;
    setIsPolling(true);
    attemptsRef.current += 1;
    setAttempts(attemptsRef.current);
    
    try {
      const result = await checkPaymentStatus(
        booking.paymentReference, 
        booking.checkoutId, 
        booking.amount, 
        booking.userPhone
      );
      
      const s = String(result.status).toLowerCase();
      const isSuccess = ['successful', 'success', 'confirmed', 'complete', 'completed', 'paid'].includes(s);
      const isFailure = ['failed', 'cancelled', 'canceled', 'rejected', 'declined', 'expired'].includes(s);

      if (isSuccess) {
        setTransactionCode(result.transactionCode);
        setStep(3);
      } else if (isFailure) {
        setError(s.includes('cancel') ? 'Transaction cancelled on phone.' : 'Payment request failed.');
      }
      setIsGatewayDown(false);
    } catch (err: any) {
      if (err.message === 'Failed to fetch') {
        setIsGatewayDown(true);
      }
      console.warn("Status Poll Error (Handled):", err);
    } finally {
      setIsPolling(false);
    }
  };

  useEffect(() => {
    let interval: number;
    const startPolling = () => {
      setStep(2);
      pollStatus(); 
      interval = window.setInterval(() => pollStatus(), 5000);
    };
    const timer = setTimeout(startPolling, 2000);
    return () => {
      clearTimeout(timer);
      if (interval) clearInterval(interval);
    };
  }, [booking.paymentReference, booking.checkoutId]);

  const handleManualVerify = async () => {
    if (!manualCode.trim()) return;
    setIsVerifyingManual(true);
    setManualError('');
    try {
      const result = await searchByTransactionCode(manualCode);
      if (result) {
        setTransactionCode(result.transactionCode || manualCode);
        setStep(3);
      } else {
        setManualError("Transaction not found. Checking...");
        // If gateway is down, we might need to bypass
        if (isGatewayDown && manualCode.length >= 8) {
           setManualError("Gateway unreachable. Use Bypass if you have an SMS confirmation.");
        }
      }
    } catch (err) {
      setManualError("Search interrupted.");
    } finally {
      setIsVerifyingManual(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-indigo-950/98 backdrop-blur-2xl"></div>
      
      <div className="relative bg-white w-full max-w-md rounded-[2.5rem] p-10 text-center shadow-2xl animate-scale-in border border-indigo-100">
        {error ? (
          <div className="animate-fade-in">
            <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-10 h-10 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
            </div>
            <h2 className="text-xl font-black text-gray-900 mb-2 uppercase tracking-tight">{error.includes('cancel') ? 'Cancelled' : 'Failed'}</h2>
            <p className="text-gray-500 mb-8 text-sm italic">{error}</p>
            <button onClick={onFail} className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-bold shadow-lg">Try Again</button>
          </div>
        ) : (
          <>
            {step === 1 && (
              <div className="animate-pulse py-10">
                <div className="w-20 h-20 bg-indigo-50 rounded-full flex items-center justify-center mx-auto mb-6">
                  <svg className="w-10 h-10 text-indigo-600 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
                </div>
                <h2 className="text-xl font-black text-gray-900 mb-2 uppercase italic tracking-tighter">Initializing Gateway</h2>
              </div>
            )}

            {step === 2 && (
              <div className="animate-fade-in">
                 {!showManualInput ? (
                   <>
                    <div className="mb-6 p-5 bg-indigo-50 rounded-[1.5rem] border border-indigo-100 inline-block w-full">
                       <p className="text-[10px] text-indigo-400 uppercase font-black tracking-widest mb-1">Request Ref</p>
                       <p className="text-xl font-mono font-black text-indigo-600">{booking.paymentReference}</p>
                    </div>

                    <div className="w-16 h-16 bg-yellow-50 rounded-full flex items-center justify-center mx-auto mb-6 relative">
                      <svg className="w-8 h-8 text-yellow-500 animate-bounce" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                    </div>

                    <h2 className="text-xl font-black text-gray-900 mb-2 tracking-tight uppercase italic">Checking Payment...</h2>
                    {isGatewayDown && (
                       <p className="text-red-500 text-[10px] font-black uppercase mb-4 animate-pulse">Gateway Unreachable (CORS/Network)</p>
                    )}
                    <p className="text-gray-500 px-4 mb-8 text-sm italic font-medium">Please enter your M-Pesa PIN on your phone. Syncing automatically...</p>
                    
                    <div className="space-y-4">
                      <button 
                        onClick={() => pollStatus(true)} 
                        disabled={isPolling}
                        className="w-full bg-white text-indigo-600 py-3 rounded-2xl font-black text-xs border-2 border-indigo-100 hover:bg-indigo-50 transition uppercase tracking-widest flex items-center justify-center gap-2"
                      >
                        {isPolling ? 'Syncing...' : 'Sync Now'}
                      </button>
                      <button 
                        onClick={() => setShowManualInput(true)} 
                        className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-bold text-sm shadow-xl active:scale-95 transition"
                      >
                        I've Paid - Get Receipt
                      </button>
                    </div>
                   </>
                 ) : (
                   <div className="animate-scale-in">
                      <h2 className="text-xl font-black text-gray-900 mb-6 text-indigo-600 uppercase">Enter M-Pesa Code</h2>
                      <div className="space-y-4 mb-8">
                        <input 
                          type="text" 
                          placeholder="e.g. RJ78XY12" 
                          value={manualCode}
                          onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                          className="w-full px-6 py-5 rounded-2xl border-2 border-indigo-100 bg-indigo-50/20 focus:border-indigo-500 focus:bg-white outline-none text-center font-mono text-xl font-black uppercase tracking-widest transition"
                        />
                        {manualError && <p className="text-red-500 text-[10px] font-black uppercase tracking-widest">{manualError}</p>}
                        
                        <button 
                          onClick={handleManualVerify}
                          disabled={isVerifyingManual || manualCode.length < 4}
                          className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-bold shadow-xl flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          {isVerifyingManual ? 'Searching...' : 'Search Transaction'}
                        </button>

                        {(isGatewayDown || attempts > 5) && manualCode.length >= 8 && (
                          <div className="mt-4 p-4 bg-green-50 rounded-2xl border border-dashed border-green-200">
                             <p className="text-[10px] text-green-700 font-black uppercase mb-3">Gateway Delay Detected</p>
                             <button 
                              onClick={() => onConfirm(manualCode)}
                              className="w-full bg-white text-green-600 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest border border-green-100 shadow-sm active:scale-95"
                            >
                              Bypass & Get My Receipt
                            </button>
                          </div>
                        )}
                      </div>
                      <button onClick={() => setShowManualInput(false)} className="text-xs font-black text-indigo-400 hover:underline uppercase tracking-widest">Wait for auto-check</button>
                   </div>
                 )}
              </div>
            )}

            {step === 3 && (
              <div className="animate-scale-in py-6">
                 <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-8 ring-4 ring-green-50">
                  <svg className="w-10 h-10 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"></path></svg>
                </div>
                <h2 className="text-3xl font-black text-green-600 mb-2 uppercase italic tracking-tighter">Verified</h2>
                <p className="text-gray-500 mb-8 font-bold italic">Transaction successfully verified.</p>
                {transactionCode && (
                  <div className="mb-8 p-5 bg-indigo-50 rounded-3xl border border-indigo-100 inline-block w-full">
                    <p className="text-[10px] text-indigo-400 uppercase font-black tracking-widest mb-1">M-Pesa Reference</p>
                    <p className="text-xl font-mono font-black text-indigo-600">{transactionCode}</p>
                  </div>
                )}
                <button 
                  onClick={() => onConfirm(transactionCode)} 
                  className="w-full gradient-bg text-white py-5 rounded-2xl font-black text-lg shadow-xl active:scale-95 uppercase tracking-widest"
                >
                  Generate Receipt & Pass
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default PaymentStatus;
