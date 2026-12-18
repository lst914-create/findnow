import {listPartnerPosts,listPartnerProfiles,partnerStoreConfigured} from './partnerStore';
import {renewalView} from './renewalView';

export async function renewalListings(){
 const view=await renewalView();
 if(!view?.catalog||!partnerStoreConfigured())return null;
 const [posts,profiles]=await Promise.all([listPartnerPosts(),listPartnerProfiles()]);
 const sellers=new Map(profiles.filter(p=>p.role==='realtor'&&p.status==='approved'&&p.membership_status==='active'&&p.public_contact).map(p=>[p.id,p.display_name]));
 const catalog=new Map(view.catalog.map(t=>[t.id,t]));
 return posts.flatMap(post=>{
   if(post.kind!=='listing'||post.status!=='approved'||!post.renewal_id||!sellers.has(post.partner_id))return [];
   const target=catalog.get(view.redirects?.[post.renewal_id]||post.renewal_id);
   if(!target||/해제|청산|폐지|준공|해산/.test(target.stage))return [];
   return [{id:post.id,project:target.id,site:target.site,title:post.title,price:post.price_text,body:post.body,agency:sellers.get(post.partner_id),contact:post.contact_url&&/^(https?:|tel:)/i.test(post.contact_url)?post.contact_url:null}];
 });
}
