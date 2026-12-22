// Limit actual decompressed bytes, including when the ZIP directory has
// inaccurate size hints. Ignore unreferenced entries entirely.
function readZipBlob(file,budget,overflow){
  return new Promise((resolve,reject)=>{
    const stream=file.internalStream('uint8array'),chunks=[]
    let size=0
    stream.on('data',chunk=>{
      size+=chunk.length
      if(size>budget){stream.pause();reject(overflow());return}
      chunks.push(chunk)
    }).on('error',reject).on('end',()=>resolve(new Blob(chunks))).resume()
  })
}
