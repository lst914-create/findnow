// Isolated settlement regression tests. Never contact storage or the payment processor.
const assert=require('node:assert/strict'), M=require('node:module'),old=M._load;
global.fetch=async()=>{throw Error('No network allowed')};
M._load=function(id,...args){
 if(id.endsWith('/r2TransactionArchive'))return {putR2JsonObject:async()=>{}};
 if(id.endsWith('/fieldVisitStore'))return {saveFieldVisit:async()=>{}};
 return old.call(this,id,...args)
};
const {settleOrder,publicOrder}=require('../src/lib/tossPayments.ts');
const {applyRefund,memberStatus}=require('../src/lib/memberStore.ts');
const {settleVisit}=require('../src/lib/fieldVisitPayment.ts');
const payment={orderId:'example',totalAmount:10000,paymentKey:'test-unit-key',status:'DONE'};
function order(){return {order_id:'example',cycle:'monthly',amount:10000,status:'ready'}}
(async()=>{
 const m={id:'fixture',admin_state:'open',payments:[],pending_order:order()};
 await assert.rejects(settleOrder(m,{...payment,totalAmount:1}),{code:'AMOUNT_MISMATCH'});
 await assert.rejects(settleOrder(m,{...payment,orderId:'wrong'}),{code:'ORDER_MISMATCH'});
 await settleOrder(m,{...payment,status:'WAITING_FOR_DEPOSIT',virtualAccount:{bankCode:'00'}});
 assert.equal(m.pending_order.status,'waiting_deposit');
 await settleOrder(m,payment);await settleOrder(m,payment);
 assert.equal(m.payments.length,1);
 assert.equal(memberStatus(m),'active');
 assert.throws(()=>applyRefund(m,{amount:10001}));
 const part={...payment,status:'PARTIAL_CANCELED',cancels:[{cancelAmount:3000}]};
 const full={...payment,status:'CANCELED'};
 for(const p of [part,part,full,full,payment])await settleOrder(m,p);
 assert.deepEqual(m.payments.map(p=>p.amount),[10000,-3000,-7000]);
 assert.equal(publicOrder(m.pending_order).status,'refunded');
 assert.equal(memberStatus(m),'canceled');
 const v={payment:order(),status:'unpaid'};
 await settleVisit(v,payment);await settleVisit(v,part);
 assert.notEqual(v.payment.refund,'done');
 await settleVisit(v,full);await settleVisit(v,full);
 assert.equal(v.status,'canceled');
 assert.equal(v.payment.refunded_amount,10000);
 const unpaid={payment:order(),status:'unpaid'};
 await settleVisit(unpaid,{...payment,status:'EXPIRED'});
 assert.equal(unpaid.payment,null);
 console.log('Offline checkout, ownership amount, deposit, duplicate, partial and full cancellation checks passed');
})().catch(e=>{console.error(e);process.exitCode=1})
