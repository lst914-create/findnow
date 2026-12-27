export function dongPath(code:string,dong:string){
 return /^[가-힣0-9· ]+(동|가|읍|면|리)$/.test(dong)&&dong===dong.trim()
   ? "/apt/region/"+code+"/"+encodeURIComponent(dong) : "";
}
