import {NextRequest} from "next/server";
import {isAdminRequest} from "@/lib/adminAuth";
import {getR2JsonObject,listR2TransactionObjectKeys} from "@/lib/r2TransactionArchive";

export async function GET(request:NextRequest){
 if(!await isAdminRequest(request))return Response.json({}, {status:401});
 const keys=(await listR2TransactionObjectKeys("seo/daily/")).sort().reverse().slice(0,28);
 const reports=await Promise.all(keys.map(k=>getR2JsonObject<Record<string,unknown>|null>(k,null)));
 return Response.json(reports.filter(Boolean).map((r,i)=>i?{day:r?.day,urls:r?.urls,referralViews:r?.referralViews,errors:r?.errors}:r),{headers:{"Cache-Control":"private, no-store"}});
}
