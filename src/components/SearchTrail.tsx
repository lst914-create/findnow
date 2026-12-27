import { SITE_URL } from "@/lib/site";
export default function SearchTrail({items}:{items:[string,string][]}){
 const json={"@context":"https://schema.org","@type":"BreadcrumbList",itemListElement:items.map(([name,path],i)=>({"@type":"ListItem",position:i+1,name,item:SITE_URL+path}))};
 return <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(json).replace(/</g,"\\u003c")}}/>;
}
