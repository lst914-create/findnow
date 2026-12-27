import SearchTrail from "@/components/SearchTrail";
import Client from "./Client";
import {recentNotices} from "@/lib/subscriptionIndex";
import FeaturedNotices from "@/components/FeaturedNotices";
export const dynamic="force-dynamic";
export default async function Page(){
 const initial=await recentNotices().catch(()=>[]);
 return <><SearchTrail items={[["홈","/"],["분양·청약","/subscriptions"],["청약 달력","/subscriptions/calendar"]]}/><Client initial={initial}/>
 <FeaturedNotices notices={initial.slice(0,12)} /></>;
}
