<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
import { hydrateSession, useSession } from '@/stores/session'

onLaunch(() => {
  hydrateSession()
  if (useSession().signedIn) {
    uni.reLaunch({ url: '/pages/workbenches/index' })
  }
})
</script>

<style lang="scss">
@use './styles/app.scss';
</style>
