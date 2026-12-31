package com.ruoyi.web.controller.xiang;

import java.util.List;
import org.apache.shiro.authz.annotation.RequiresPermissions;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.ui.ModelMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseBody;
import com.ruoyi.common.annotation.Log;
import com.ruoyi.common.core.controller.BaseController;
import com.ruoyi.common.core.domain.AjaxResult;
import com.ruoyi.common.core.page.TableDataInfo;
import com.ruoyi.common.core.text.Convert;
import com.ruoyi.common.enums.BusinessType;
import com.ruoyi.common.utils.poi.ExcelUtil;
import com.ruoyi.system.domain.XiangDeity;
import com.ruoyi.system.service.IXiangDeityService;

/**
 * 上香角色管理（香云柱小程序祈福角色）
 * 所有写操作均标注 @Log，自动写入 RuoYi 操作日志 sys_oper_log。
 */
@Controller
@RequestMapping("/xiang/deity")
public class XiangDeityController extends BaseController
{
    private static final String PREFIX = "xiang/deity";

    @Autowired
    private IXiangDeityService deityService;

    @RequiresPermissions("xiang:deity:view")
    @GetMapping()
    public String deity()
    {
        return PREFIX + "/deity";
    }

    @RequiresPermissions("xiang:deity:list")
    @PostMapping("/list")
    @ResponseBody
    public TableDataInfo list(XiangDeity deity)
    {
        startPage();
        List<XiangDeity> list = deityService.selectXiangDeityList(deity);
        return getDataTable(list);
    }

    @Log(title = "上香角色管理", businessType = BusinessType.EXPORT)
    @RequiresPermissions("xiang:deity:export")
    @PostMapping("/export")
    @ResponseBody
    public AjaxResult export(XiangDeity deity)
    {
        List<XiangDeity> list = deityService.selectXiangDeityList(deity);
        ExcelUtil<XiangDeity> util = new ExcelUtil<XiangDeity>(XiangDeity.class);
        return util.exportExcel(list, "上香角色数据");
    }

    @RequiresPermissions("xiang:deity:remove")
    @Log(title = "上香角色管理", businessType = BusinessType.DELETE)
    @PostMapping("/remove")
    @ResponseBody
    public AjaxResult remove(String ids)
    {
        return toAjax(deityService.deleteXiangDeityByIds(Convert.toLongArray(ids)));
    }

    @RequiresPermissions("xiang:deity:add")
    @GetMapping("/add")
    public String add()
    {
        return PREFIX + "/add";
    }

    @RequiresPermissions("xiang:deity:add")
    @Log(title = "上香角色管理", businessType = BusinessType.INSERT)
    @PostMapping("/add")
    @ResponseBody
    public AjaxResult addSave(XiangDeity deity)
    {
        return toAjax(deityService.insertXiangDeity(deity));
    }

    @RequiresPermissions("xiang:deity:edit")
    @GetMapping("/edit/{id}")
    public String edit(@PathVariable("id") Long id, ModelMap mmap)
    {
        XiangDeity deity = deityService.selectXiangDeityById(id);
        if (deity == null)
        {
            return "redirect:" + PREFIX;
        }
        mmap.put("deity", deity);
        return PREFIX + "/edit";
    }

    @RequiresPermissions("xiang:deity:edit")
    @Log(title = "上香角色管理", businessType = BusinessType.UPDATE)
    @PostMapping("/edit")
    @ResponseBody
    public AjaxResult editSave(XiangDeity deity)
    {
        return toAjax(deityService.updateXiangDeity(deity));
    }

    /**
     * 校验英文标识唯一（新增 / 编辑表单远程校验）
     */
    @PostMapping("/checkSlugUnique")
    @ResponseBody
    public boolean checkSlugUnique(String slug, Long id)
    {
        return deityService.checkSlugUnique(slug, id);
    }
}
